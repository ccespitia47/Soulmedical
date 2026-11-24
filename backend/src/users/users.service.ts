import { Injectable, ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User, UserRole } from './user.entity';
import { EmailService } from '../email/email.service';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private readonly emailService: EmailService,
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

  async findById(id: number): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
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
  }

  async findAll(): Promise<Omit<User, 'password'>[]> {
    const users = await this.usersRepository.find({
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
  ): Promise<Omit<User, 'password'>> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Usuario no encontrado');
    await this.usersRepository.update(id, { permissions });
    const updated = await this.findById(id);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password: _p, ...rest } = updated!;
    return rest;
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
  ): Promise<Omit<User, 'password'>> {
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
    const updated = await this.findById(id);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password: _p, ...rest } = updated!;
    return rest;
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
  }

  async toggleActive(id: number): Promise<Omit<User, 'password'>> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Usuario no encontrado');
    await this.usersRepository.update(id, { isActive: !user.isActive });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password: _p, ...rest } = { ...user, isActive: !user.isActive };
    return rest;
  }

  // ── 2FA (TOTP) ────────────────────────────────────────────────────────────

  /** Guarda el secret generado mientras el usuario aún no confirma el setup. */
  async setTotpSecret(id: number, secret: string): Promise<void> {
    await this.usersRepository.update(id, { totpSecret: secret });
  }

  /**
   * Guarda un secret nuevo y deja el 2FA ACTIVO en una sola escritura.
   * Lo usa el admin al generar el QR para compartir: si quedara inactivo,
   * el próximo login regeneraría el secret y el QR compartido no serviría.
   */
  async setActiveTotpSecret(id: number, secret: string): Promise<void> {
    await this.usersRepository.update(id, { totpSecret: secret, totpEnabled: true });
  }

  /** Activa el 2FA tras la confirmación del primer código válido. */
  async enableTotp(id: number): Promise<void> {
    await this.usersRepository.update(id, { totpEnabled: true });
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

    await this.usersRepository.update(id, { totpSecret: null, totpEnabled: false });

    if (!actorId || actorId === id) return;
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

  /** Crea un admin inicial si no existe ningún usuario */
  async seedAdmin(): Promise<void> {
    const count = await this.usersRepository.count();
    if (count === 0) {
      await this.create(
        'Julian Leonardo Cobos Rodriguez',
        'bi2@sarapacientes.com',
        'Julian1030*',
        UserRole.ADMIN,
      );
      console.log('Usuario admin seed creado: bi2@sarapacientes.com');
    }
  }
}