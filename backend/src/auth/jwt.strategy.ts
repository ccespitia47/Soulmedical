import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../users/users.service';
import { isSessionPayload } from './session-token';

// Sin fallback: si JWT_SECRET no está en el entorno, lanzamos error fatal al
// arrancar. Un fallback público haría que los tokens se firmen con un secret
// conocido y cualquiera podría forjar tokens de admin.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error(
    '[FATAL] JWT_SECRET debe estar definido en .env con al menos 32 caracteres aleatorios. ' +
      'Genera uno con: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"',
  );
}
export const JWT_SECRET = process.env.JWT_SECRET;

/** Lo que queda en `req.user` para una sesión. */
export type SessionUser = { id: number; email: string; role: string; name: string };

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly usersService: UsersService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: JWT_SECRET,
    });
  }

  /**
   * Solo acepta tokens de SESIÓN (ver session-token.ts): rechaza los de paso
   * de 2FA y los de formulario público aunque estén bien firmados. Luego lee
   * el usuario (caché de 10 s): si está inactivo, eliminado o su tokenVersion
   * cambió, la sesión muere. El rol sale de la BD, no del token.
   */
  async validate(payload: unknown): Promise<SessionUser> {
    if (!isSessionPayload(payload)) {
      throw new UnauthorizedException('Token inválido para esta operación');
    }
    const user = await this.usersService.findSessionUser(payload.sub);
    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('Sesión no válida. Vuelve a iniciar sesión.');
    }
    if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) {
      throw new UnauthorizedException('Tu sesión se cerró. Vuelve a iniciar sesión.');
    }
    return { id: user.id, email: user.email, role: user.role, name: user.name };
  }
}
