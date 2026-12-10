import {
  Injectable,
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { UserRole } from '../users/user.entity';
import { EmailService } from '../email/email.service';
import { TotpService } from './totp.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { getEffectivePermissions } from './permissions';
import { AUD_2FA, SESSION_TOKEN_TYPE, SessionTokenPayload } from './session-token';
import { LoginAttemptsService, loginKey, twoFactorKey } from './login-attempts.service';

/** Hash de relleno para comparar cuando el correo no existe (misma latencia). */
let dummyHashPromise: Promise<string> | null = null;
function dummyPasswordHash(): Promise<string> {
  dummyHashPromise ??= bcrypt.hash(randomBytes(16).toString('hex'), 12);
  return dummyHashPromise;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private emailService: EmailService,
    private totpService: TotpService,
    private attempts: LoginAttemptsService,
  ) {}

  // ── Login en dos pasos ──────────────────────────────────────────────────
  // Paso 1: valida email/password. Si el usuario ya tiene 2FA activo, NO
  // entrega el JWT: entrega un "pendingToken" de vida corta que el cliente
  // debe acompañar del código TOTP en /auth/2fa/verify-login.
  // Si el usuario NO tiene 2FA activo todavía, entrega un "setupToken" para
  // que el cliente lo lleve a configurar el 2FA (obligatorio, no puede
  // saltarse este paso).
  async login(dto: LoginDto) {
    const key = loginKey(dto.email);
    this.attempts.assertAllowed(key);

    const user = await this.usersService.findByEmail(dto.email);
    // bcrypt se ejecuta SIEMPRE (con un hash de relleno si el correo no
    // existe) para que el tiempo de respuesta no revele qué correos están
    // registrados.
    const passwordValid = await bcrypt.compare(
      dto.password ?? '',
      user?.password ?? (await dummyPasswordHash()),
    );
    if (!user || !passwordValid) {
      this.attempts.recordFailure(key);
      throw new UnauthorizedException('Credenciales incorrectas');
    }
    this.attempts.reset(key);

    // Soft delete: cuentas eliminadas quedan en la BD (para conservar sus
    // submissions viejas) pero no pueden entrar. Mensaje distinto para que
    // el usuario sepa contactar a un admin; solo se muestra con la
    // contraseña correcta, así no sirve para averiguar qué cuentas existen.
    if (user.deletedAt) {
      throw new UnauthorizedException(
        'Cuenta no disponible. Contacta al administrador.',
      );
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // Cuenta exenta del 2FA (integración): entra solo con contraseña.
    if (user.totpExempt) {
      this.logger.warn(`Login sin 2FA (cuenta exenta) user=${user.id}`);
      return this.issueFinalToken(user.id);
    }

    // 2FA ya configurado y activo → pide el código TOTP.
    if (user.totpEnabled && user.totpSecret) {
      const pendingToken = this.jwtService.sign(
        { sub: user.id, stage: '2fa_pending' },
        { expiresIn: '5m', audience: AUD_2FA },
      );
      return {
        requires2FA: true,
        requiresSetup: false,
        pendingToken,
      };
    }

    // 2FA obligatorio pero aún no configurado → fuerza el setup.
    const setupToken = this.jwtService.sign(
      { sub: user.id, stage: '2fa_setup' },
      { expiresIn: '10m', audience: AUD_2FA },
    );
    return {
      requires2FA: true,
      requiresSetup: true,
      setupToken,
    };
  }

  // Paso 2a: usuario sin 2FA aún. Genera secret + QR para que lo escanee.
  async start2FASetup(setupToken: string) {
    const payload = this.verifyShortToken(setupToken, '2fa_setup');
    const user = await this.usersService.findById(payload.sub);
    if (!user) throw new UnauthorizedException('Usuario no encontrado');

    // Si ya estaba activo (carrera entre pestañas), no regenerar secret.
    if (user.totpEnabled && user.totpSecret) {
      throw new BadRequestException('El doble factor ya está configurado para este usuario');
    }

    const secret = this.totpService.generateSecret();
    await this.usersService.setTotpSecret(user.id, secret);
    const qrDataUrl = await this.totpService.generateQrCodeDataUrl(user.email, secret);

    return { qrDataUrl, secret };
  }

  // Paso 2b: usuario confirma el primer código generado por su app → activa 2FA y entrega JWT.
  async confirm2FASetup(setupToken: string, code: string) {
    const payload = this.verifyShortToken(setupToken, '2fa_setup');
    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.totpSecret) {
      throw new BadRequestException('No hay un proceso de configuración de 2FA en curso');
    }

    await this.checkTotpCode(user, code, 'Código incorrecto. Verifica la hora de tu dispositivo e intenta de nuevo.');
    await this.usersService.enableTotp(user.id);
    return this.issueFinalToken(user.id);
  }

  // Paso 2c: usuario con 2FA ya activo, ingresa el código de su app.
  async verifyLogin2FA(pendingToken: string, code: string) {
    const payload = this.verifyShortToken(pendingToken, '2fa_pending');
    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.totpSecret || !user.totpEnabled) {
      throw new UnauthorizedException('Sesión inválida, vuelve a iniciar sesión');
    }

    await this.checkTotpCode(user, code, 'Código incorrecto');
    return this.issueFinalToken(user.id);
  }

  /**
   * Valida el código TOTP con límite de fallos por usuario y sin reutilizar
   * códigos: guarda el time-step aceptado y rechaza ese o anteriores.
   */
  private async checkTotpCode(
    user: { id: number; totpSecret: string | null; totpLastStep: number | null },
    code: string,
    errorMessage: string,
  ): Promise<void> {
    const key = twoFactorKey(user.id);
    this.attempts.assertAllowed(key);
    const step = await this.totpService.verifyTokenStep(
      String(code ?? '').replace(/\s+/g, ''),
      user.totpSecret ?? '',
      user.totpLastStep,
    );
    if (step === null) {
      this.attempts.recordFailure(key);
      throw new UnauthorizedException(errorMessage);
    }
    this.attempts.reset(key);
    await this.usersService.setTotpLastStep(user.id, step);
  }

  // Permite a un usuario (ya logueado) resetear su 2FA si perdió el dispositivo.
  // Requiere contraseña actual por seguridad. El admin también puede forzar
  // un reset desde el panel de Usuarios (ver users.service.resetTotp).
  async reset2FAWithPassword(userId: number, password: string) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('Usuario no encontrado');

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) throw new UnauthorizedException('Contraseña incorrecta');

    await this.usersService.resetTotp(user.id);
    return { success: true, message: 'Doble factor reiniciado. Deberás configurarlo de nuevo al ingresar.' };
  }

  private verifyShortToken(token: string, expectedStage: string): { sub: number; stage: string } {
    try {
      const payload = this.jwtService.verify<{ sub: number; stage: string }>(token, {
        audience: AUD_2FA,
      });
      if (payload.stage !== expectedStage || !Number.isSafeInteger(payload.sub)) {
        throw new UnauthorizedException('Token inválido para esta operación');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Token inválido o expirado, vuelve a iniciar sesión');
    }
  }

  private async issueFinalToken(userId: number) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('Usuario no encontrado');
    // Defensa en profundidad: si el usuario fue soft-deleted entre el
    // login inicial y esta emisión final (o entre login y refresh),
    // rechazar aquí también. issueFinalToken() es el único punto por
    // donde salen tokens de sesión — bloquearlo aquí cubre login normal,
    // 2FA setup, 2FA verify y refresh.
    if (user.deletedAt || !user.isActive) {
      throw new UnauthorizedException(
        'Cuenta no disponible. Contacta al administrador.',
      );
    }

    const payload: SessionTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      typ: SESSION_TOKEN_TYPE,
      tv: user.tokenVersion ?? 0,
    };
    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: getEffectivePermissions(user),
      },
    };
  }

  // ── Registro / forgot / reset (sin cambios funcionales) ─────────────────

  async register(dto: RegisterDto) {
    await this.usersService.create(
      dto.name,
      dto.email,
      dto.password,
      UserRole.USER,
      false,
      dto.documentNumber,
    );
    return {
      success: true,
      message:
        'Solicitud creada. Un administrador debe aprobar tu cuenta antes de que puedas ingresar.',
    };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.usersService.findByEmail(dto.email);
    const genericResponse = {
      success: true,
      message:
        'Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.',
    };

    if (!user || !user.isActive) return genericResponse;

    const token = randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await this.usersService.setResetToken(user.id, token, expiresAt);

    const appBaseUrl = process.env.APP_BASE_URL || 'http://localhost:5173';
    const resetUrl = `${appBaseUrl}/reset-password?token=${token}`;

    try {
      await this.emailService.sendPasswordReset({
        to: user.email,
        name: user.name,
        resetUrl,
      });
    } catch (err) {
      console.error('[forgotPassword] Error enviando email de reset:', err);
    }

    return genericResponse;
  }

  async resetPassword(dto: ResetPasswordDto) {
    const user = await this.usersService.findByResetToken(dto.token);
    if (
      !user ||
      !user.resetTokenExpiresAt ||
      user.resetTokenExpiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException('Token inválido o expirado');
    }
    if (!user.isActive) {
      throw new BadRequestException(
        'La cuenta no está activa. Contacta a un administrador.',
      );
    }

    try {
      await this.usersService.updatePasswordAndClearToken(user.id, dto.password);
    } catch (err) {
      console.error('[resetPassword] Error actualizando contraseña:', err);
      throw new InternalServerErrorException('No se pudo restablecer la contraseña');
    }

    return {
      success: true,
      message: 'Contraseña actualizada. Ya puedes iniciar sesión.',
    };
  }

  /**
   * Emite un JWT nuevo para un usuario ya autenticado. Se usa para
   * refrescar la sesión mientras el usuario está activo, sin pedirle
   * las credenciales otra vez.
   */
  async refreshToken(userId: number) {
    return this.issueFinalToken(userId);
  }

  /**
   * Auto-edición del perfil. Solo campos "seguros": nombre, email,
   * password (opcional), documentNumber. Explícitamente NO acepta
   * role, permissions, isActive, totpEnabled, deletedAt — para que
   * un usuario no pueda escalar privilegios editando su propio perfil.
   * Delega a UsersService.update() con el whitelist ya filtrado.
   */
  async updateOwnProfile(
    userId: number,
    changes: {
      name?: string;
      email?: string;
      password?: string;
      /** Obligatoria para cambiar la contraseña. */
      currentPassword?: string;
      documentNumber?: string;
    },
  ) {
    const safe: {
      name?: string;
      email?: string;
      password?: string;
      documentNumber?: string;
    } = {};
    if (changes.name !== undefined) safe.name = changes.name;
    if (changes.email !== undefined) {
      // Solo un admin cambia el correo: las tareas (my-tasks) y los envíos
      // se asocian por correo, así que cambiarlo uno mismo permitía tomar las
      // tareas de otra persona. Mandar el mismo correo (otras mayúsculas) sí pasa.
      const current = await this.usersService.findById(userId);
      if (!current) throw new UnauthorizedException('Usuario no encontrado');
      const changed =
        changes.email.trim().toLowerCase() !== (current.email ?? '').trim().toLowerCase();
      if (changed && current.role !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'Solo un administrador puede cambiar el correo. Pídeselo a un administrador.',
        );
      }
      safe.email = changes.email;
    }
    if (changes.password !== undefined && changes.password.length > 0) {
      // Pedir la actual evita que alguien con la sesión abierta (equipo sin
      // bloquear) cambie la contraseña y deje fuera al dueño de la cuenta.
      const current = await this.usersService.findById(userId);
      if (!current) throw new UnauthorizedException('Usuario no encontrado');
      const ok =
        !!changes.currentPassword &&
        (await bcrypt.compare(changes.currentPassword, current.password));
      if (!ok) {
        throw new BadRequestException('La contraseña actual no es correcta.');
      }
      safe.password = changes.password;
    }
    if (changes.documentNumber !== undefined) safe.documentNumber = changes.documentNumber;
    const updated = await this.usersService.update(userId, safe);
    // Cambiar la contraseña cierra todas las sesiones (tokenVersion); a esta
    // pestaña le devolvemos un token nuevo para que siga trabajando.
    if (!safe.password) return updated;
    const { access_token } = await this.issueFinalToken(userId);
    return { ...updated, access_token };
  }

  async getProfile(userId: number) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      permissions: getEffectivePermissions(user),
    };
  }
}