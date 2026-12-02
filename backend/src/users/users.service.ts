import {
  Injectable,
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { In, IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User, UserRole } from './user.entity';
import { EmailService } from '../email/email.service';
import { ApiKey, ApiKeyDocument } from '../api-keys/api-key.schema';

/** Usuario sin secretos: contraseña, semilla 2FA, token de reset ni contadores de sesión. */
export type PublicUser = Omit<
  User,
  'password' | 'totpSecret' | 'totpLastStep' | 'tokenVersion' | 'resetToken' | 'resetTokenExpiresAt'
>;

export function toPublicUser(user: User): PublicUser {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, totpSecret, totpLastStep, tokenVersion, resetToken, resetTokenExpiresAt, ...rest } = user;
  return rest;
}

/** Cuánto se reutiliza el usuario leído para validar una sesión (JwtStrategy). */
const SESSION_CACHE_TTL_MS = 10_000;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  /**
   * Caché corta del usuario por id para JwtStrategy, que lo consulta en cada
   * petición. Cada escritura de este service la invalida, así que un usuario
   * desactivado o con tokenVersion nuevo se rechaza en la siguiente petición.
   */
  private readonly sessionCache = new Map<number, { user: User | null; expiresAt: number }>();

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private readonly emailService: EmailService,
    @InjectModel(ApiKey.name)
    private readonly apiKeyModel: Model<ApiKeyDocument>,
  ) {}

  /**
   * Búsqueda por correo SIN distinguir mayúsculas/minúsculas: el admin puede
   * crear "Juan.Perez@x.com" y el usuario ingresar "juan.perez@x.com" o
   * "JUAN.PEREZ@X.COM". El correo se guarda tal cual se escribió.
   *
   * Primero intenta la coincidencia exacta (usa el índice único y resuelve
   * sin ambigüedad si existieran registros viejos que solo difieren en
   * mayúsculas); si no hay, compara con LOWER(). Ante varios candidatos
   * prefiere la cuenta no eliminada y luego la más antigua.
   */
  async findByEmail(email: string): Promise<User | null> {
    const normalized = (email ?? '').trim();
    if (!normalized) return null;
    const exact = await this.usersRepository.findOne({ where: { email: normalized } });
    if (exact) return exact;
    return this.usersRepository
      .createQueryBuilder('u')
      .where('LOWER(u.email) = LOWER(:email)', { email: normalized })
      .orderBy('u.deletedAt', 'ASC', 'NULLS FIRST')
      .addOrderBy('u.id', 'ASC')
      .getOne();
  }

  /** ¿Otro usuario (incluye eliminados, igual que al crear) ya usa este correo? */
  private async emailTakenByOther(email: string, excludeId: number): Promise<boolean> {
    const count = await this.usersRepository
      .createQueryBuilder('u')
      .where('LOWER(u.email) = LOWER(:email)', { email })
      .andWhere('u.id <> :id', { id: excludeId })
      .getCount();
    return count > 0;
  }

  /**
   * Lanza si el id no es un entero positivo. Antes `findById(undefined)`
   * llegaba a TypeORM como `where: {}` y devolvía el PRIMER usuario (el
   * admin): un token sin `sub` terminaba con sesión de administrador.
   */
  async findById(id: number): Promise<User | null> {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new BadRequestException('Id de usuario inválido');
    }
    return this.usersRepository.findOne({ where: { id } });
  }

  /** Usuario para validar una sesión, con caché de SESSION_CACHE_TTL_MS. */
  async findSessionUser(id: number): Promise<User | null> {
    const hit = this.sessionCache.get(id);
    if (hit && hit.expiresAt > Date.now()) return hit.user;
    const user = await this.findById(id);
    this.sessionCache.set(id, { user, expiresAt: Date.now() + SESSION_CACHE_TTL_MS });
    return user;
  }

  private invalidateSession(id: number): void {
    this.sessionCache.delete(id);
  }

  /**
   * Invalida todas las sesiones abiertas del usuario (JwtStrategy compara el
   * `tv` del token con esta columna). Se llama al cambiar la contraseña,
   * desactivar, eliminar o reiniciar/regenerar el 2FA.
   */
  async bumpTokenVersion(id: number): Promise<void> {
    await this.usersRepository.increment({ id }, 'tokenVersion', 1);
    this.invalidateSession(id);
  }

  /** Último time-step TOTP aceptado: el mismo código no sirve dos veces. */
  async setTotpLastStep(id: number, step: number): Promise<void> {
    await this.usersRepository.update(id, { totpLastStep: step });
  }

  async findByIds(ids: number[]): Promise<Record<number, { name: string; email: string }>> {
    if (!ids.length) return {};
    const users = await this.usersRepository.find({ where: { id: In(ids) }, select: ['id', 'name', 'email'] });
    const out: Record<number, { name: string; email: string }> = {};
    for (const u of users) out[u.id] = { name: u.name, email: u.email };
    return out;
  }

  async create(
    name: string,
    email: string,
    password: string,
    role: UserRole = UserRole.USER,
    isActive = true,
    documentNumber?: string | null,
  ): Promise<User> {
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new ConflictException('Ya existe un usuario con este correo');
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = this.usersRepository.create({
      name,
      email,
      password: hashedPassword,
      role,
      isActive,
      documentNumber: documentNumber?.trim() || null,
    });

    return this.usersRepository.save(user);
  }

  async findByResetToken(token: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { resetToken: token } });
  }

  async setResetToken(userId: number, token: string, expiresAt: Date): Promise<void> {
    await this.usersRepository.update(userId, {
      resetToken: token,
      resetTokenExpiresAt: expiresAt,
    });
  }

  async updatePasswordAndClearToken(userId: number, newPassword: string): Promise<void> {
    const hashed = await bcrypt.hash(newPassword, 12);
    await this.usersRepository.update(userId, {
      password: hashed,
      resetToken: null,
      resetTokenExpiresAt: null,
    });
    await this.bumpTokenVersion(userId);
  }

  async findAll(): Promise<Omit<User, 'password'>[]> {
    const users = await this.usersRepository.find({
      // Los eliminados (soft delete, ver `remove`) no se listan: siguen en la
      // base por trazabilidad de sus envíos, pero ya no son usuarios.
      where: { deletedAt: IsNull() },
      select: [
        'id',
        'name',
        'email',
        'role',
        'isActive',
        'permissions',
        'totpEnabled',
        'documentNumber',
        'createdAt',
      ],
    });
    return users;
  }

  async updatePermissions(
    id: number,
    permissions: string[],
  ): Promise<PublicUser> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Usuario no encontrado');
    await this.usersRepository.update(id, { permissions });
    this.invalidateSession(id);
    const updated = await this.findById(id);
    return toPublicUser(updated!);
  }

  async update(
    id: number,
    changes: {
      name?: string;
      email?: string;
      role?: UserRole;
      password?: string;
      documentNumber?: string | null;
    },
  ): Promise<PublicUser> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Usuario no encontrado');

    // Correo duplicado (sin distinguir mayúsculas) con OTRO usuario. Cambiar
    // solo las mayúsculas del propio correo sí está permitido.
    if (changes.email !== undefined) {
      changes = { ...changes, email: changes.email.trim() };
      if (await this.emailTakenByOther(changes.email!, id)) {
        throw new ConflictException('Ya existe un usuario con este correo');
      }
    }

    if (changes.password) {
      changes = { ...changes, password: await bcrypt.hash(changes.password, 12) };
    }
    // Trim del documento; string vacío se guarda como null.
    if ('documentNumber' in changes) {
      changes.documentNumber = changes.documentNumber?.trim() || null;
    }
    await this.usersRepository.update(id, changes);
    if (changes.password) await this.bumpTokenVersion(id);
    else this.invalidateSession(id);
    const updated = await this.findById(id);
    return toPublicUser(updated!);
  }

  /**
   * Soft delete: NO borra la fila (perderíamos email/nombre y las
   * submissions históricas del usuario quedarían huérfanas). Marca
   * `deletedAt` + `isActive:false`. El login rechaza usuarios con
   * deletedAt != null con mensaje "cuenta no disponible". Reversible:
   * un admin puede restaurar limpiando `deletedAt`.
   */
  async remove(id: number, deletedById?: number): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Usuario no encontrado');
    await this.usersRepository.update(id, {
      isActive: false,
      deletedAt: new Date(),
      deletedById: deletedById ?? null,
    });
    await this.bumpTokenVersion(id);
    // Sus API keys dejan de funcionar con él (ApiKeyGuard ya rechaza dueños
    // eliminados; esto además las muestra como revocadas en el panel).
    await this.apiKeyModel.updateMany({ createdById: id, isActive: true }, { isActive: false });
  }

  async toggleActive(id: number): Promise<PublicUser> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Usuario no encontrado');
    await this.usersRepository.update(id, { isActive: !user.isActive });
    await this.bumpTokenVersion(id);
    return toPublicUser({ ...user, isActive: !user.isActive });
  }

  // ── 2FA (TOTP) ────────────────────────────────────────────────────────────

  /** Guarda el secret generado mientras el usuario aún no confirma el setup. */
  async setTotpSecret(id: number, secret: string): Promise<void> {
    await this.usersRepository.update(id, { totpSecret: secret, totpLastStep: null });
    this.invalidateSession(id);
  }

  /**
   * Guarda un secret nuevo y deja el 2FA ACTIVO en una sola escritura.
   * Lo usa el admin al generar el QR para compartir: si quedara inactivo,
   * el próximo login regeneraría el secret y el QR compartido no serviría.
   */
  async setActiveTotpSecret(id: number, secret: string): Promise<void> {
    await this.usersRepository.update(id, { totpSecret: secret, totpEnabled: true, totpLastStep: null });
    // Sin bumpTokenVersion: el admin puede generarse su propio QR y no debe
    // quedar fuera de su sesión por eso.
    this.invalidateSession(id);
  }

  /** Activa el 2FA tras la confirmación del primer código válido. */
  async enableTotp(id: number): Promise<void> {
    await this.usersRepository.update(id, { totpEnabled: true });
    this.invalidateSession(id);
  }

  /**
   * Borra el secret y desactiva el 2FA. Si `actorId` se provee y es distinto
   * al `id` reseteado, notificamos por email al usuario afectado (es decir,
   * un admin reseteó a otro usuario — el usuario debe enterarse por seguridad).
   *
   * Self-reset (actorId === id, o sin actorId) NO envía email — el usuario
   * lo hizo a propósito.
   *
   * El envío del email es best-effort: si falla, la operación de reset
   * sigue exitosa (el log queda como rastro).
   */
  async resetTotp(id: number, actorId?: number): Promise<void> {
    const targetBefore = await this.findById(id);
    if (!targetBefore) throw new NotFoundException('Usuario no encontrado');

    await this.usersRepository.update(id, { totpSecret: null, totpEnabled: false, totpLastStep: null });

    // Auto-reset: el usuario ya probó su contraseña y sigue trabajando (el
    // modal se lo dice), así que su sesión sigue. Si lo hizo un admin sobre
    // otro usuario (dispositivo perdido o comprometido), se cierran sus sesiones.
    if (!actorId || actorId === id) {
      this.invalidateSession(id);
      return;
    }
    await this.bumpTokenVersion(id);
    try {
      const actor = await this.findById(actorId);
      await this.emailService.sendTwoFactorResetNotice({
        to: targetBefore.email,
        userName: targetBefore.name,
        actorName: actor?.name,
      });
    } catch (err) {
      this.logger.error('[resetTotp] No se pudo enviar el aviso por email:', err);
    }
  }

  /**
   * Crea el admin inicial solo si la tabla está vacía Y el entorno trae
   * SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD (y opcional SEED_ADMIN_NAME).
   * Sin esas variables no crea nada: las credenciales nunca van en el código.
   */
  async seedAdmin(): Promise<void> {
    const count = await this.usersRepository.count();
    if (count > 0) return;
    const email = process.env.SEED_ADMIN_EMAIL?.trim();
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!email || !password) {
      this.logger.warn('No hay usuarios y faltan SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD: no se crea admin inicial.');
      return;
    }
    const name = process.env.SEED_ADMIN_NAME?.trim() || 'Administrador';
    await this.create(name, email, password, UserRole.ADMIN);
    this.logger.log(`Admin inicial creado: ${email}`);
  }

}