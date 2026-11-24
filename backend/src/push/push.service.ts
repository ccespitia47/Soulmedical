import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import * as webpush from 'web-push';
import { PushSubscription } from './push-subscription.entity';
import { User } from '../users/user.entity';
import { isAllowedPushEndpoint, MAX_KEY_LENGTH, pushServiceName } from './push-endpoint';
import { loadVapidConfig, VapidConfig } from './vapid';

/**
 * Lo que se muestra en la notificación. Va cifrado pero se ve en la pantalla
 * bloqueada: solo texto corto y NO sensible (nada de pacientes ni datos
 * personales). `url` siempre es una ruta interna de la app.
 */
export type PushPayload = { title: string; body: string; url?: string; tag?: string };

export type PushSendResult = {
  service: string;
  ok: boolean;
  status?: number;
  reason?: string;
};

export type SubscriptionInput = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
};

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly vapid: VapidConfig | null = loadVapidConfig();

  constructor(
    @InjectRepository(PushSubscription)
    private readonly subs: Repository<PushSubscription>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {
    if (this.vapid) {
      webpush.setVapidDetails(this.vapid.subject, this.vapid.publicKey, this.vapid.privateKey);
    } else {
      this.logger.warn('VAPID no configurado: las notificaciones push están deshabilitadas.');
    }
  }

  get enabled(): boolean {
    return this.vapid !== null;
  }

  getPublicKey(): string | null {
    return this.vapid?.publicKey ?? null;
  }

  async subscribe(userId: number, input: SubscriptionInput): Promise<void> {
    const { endpoint } = input;
    const p256dh = input.keys?.p256dh;
    const auth = input.keys?.auth;
    if (!isAllowedPushEndpoint(endpoint)) {
      throw new BadRequestException('Servicio de notificaciones no permitido');
    }
    if (!isShortString(p256dh) || !isShortString(auth)) {
      throw new BadRequestException('Llaves de suscripción inválidas');
    }

    const existing = await this.subs.findOne({ where: { endpoint } });
    if (existing && existing.userId !== userId) {
      // No se reasigna: el dispositivo quedó registrado por otra persona.
      throw new ConflictException(
        'Este navegador ya tiene las notificaciones activas para otro usuario.',
      );
    }
    if (existing) {
      await this.subs.update(existing.id, { p256dh, auth });
      return;
    }
    await this.subs.insert({ userId, endpoint, p256dh, auth });
  }

  async unsubscribe(userId: number, endpoint: unknown): Promise<void> {
    if (typeof endpoint !== 'string') return;
    await this.subs.delete({ userId, endpoint });
  }

  /** Envía a todos los dispositivos del usuario y limpia los que ya no existen. */
  async sendToUser(userId: number, payload: PushPayload): Promise<PushSendResult[]> {
    if (!this.vapid) return [];
    const list = await this.subs.find({ where: { userId } });
    const body = JSON.stringify(payload);
    return Promise.all(list.map((s) => this.sendOne(s, body)));
  }

  /**
   * Envía al usuario de SoulForms con ese email, si existe y está activo.
   * Los destinatarios de tareas pueden ser externos (sin cuenta): en ese caso
   * no hace nada y el correo sigue siendo el canal principal.
   */
  async sendToEmail(email: string, payload: PushPayload): Promise<void> {
    if (!this.vapid || !email) return;
    const user = await this.users
      .createQueryBuilder('u')
      .select(['u.id'])
      .where('LOWER(u.email) = :email', { email: email.trim().toLowerCase() })
      .andWhere('u.isActive = true')
      .andWhere({ deletedAt: IsNull() })
      .getOne();
    if (!user) return;
    await this.sendToUser(user.id, payload);
  }

  private async sendOne(s: PushSubscription, body: string): Promise<PushSendResult> {
    const service = pushServiceName(s.endpoint);
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        body,
        // TTL 24 h: si el equipo está apagado, el servicio lo guarda un día.
        { TTL: 86_400, timeout: 10_000 },
      );
      return { service, ok: true };
    } catch (err: unknown) {
      const e = err as { statusCode?: number; body?: string; message?: string };
      const reason = String(e.body || e.message || 'error desconocido');
      const keyMismatch = /VapidPkHashMismatch|public key mismatch/i.test(reason);
      if (e.statusCode === 404 || e.statusCode === 410 || keyMismatch) {
        // Suscripción muerta (navegador borrado, permiso revocado, claves cambiadas).
        await this.subs.delete({ id: s.id }).catch(() => undefined);
      } else {
        this.logger.error(`Push rechazado (${service}) ${e.statusCode ?? ''}: ${reason}`);
      }
      return { service, ok: false, status: e.statusCode, reason };
    }
  }
}

function isShortString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= MAX_KEY_LENGTH;
}
