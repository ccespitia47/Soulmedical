/**
 * Tipos de JWT que emite el backend. Todos se firman con JWT_SECRET, así que
 * lo que los distingue es el payload y la `audience`:
 *
 * - Sesión: `{ sub, email, role, typ: 'session', tv }`. Es el ÚNICO que
 *   aceptan JwtAuthGuard / OptionalJwtAuthGuard (ver JwtStrategy).
 * - Paso de 2FA: `{ sub, stage }` con audience AUD_2FA (pendingToken /
 *   setupToken del login).
 * - Formulario público: `{ scope, formId, email }` con audience
 *   AUD_PUBLIC_FORM (tras validar el OTP por correo).
 *
 * Antes los tres compartían secreto sin distinción y JwtStrategy aceptaba
 * cualquiera: un pendingToken (solo contraseña) servía para /auth/refresh
 * y saltarse el 2FA, y el token público daba una sesión del primer usuario.
 */

export const SESSION_TOKEN_TYPE = 'session';
export const AUD_2FA = 'soulforms:2fa';
export const AUD_PUBLIC_FORM = 'soulforms:public-form';

export type SessionTokenPayload = {
  sub: number;
  email: string;
  role: string;
  typ: typeof SESSION_TOKEN_TYPE;
  /** tokenVersion del usuario al emitir. Si cambia en BD, el token muere. */
  tv: number;
};

/**
 * ¿El payload es de una sesión? Acepta también las sesiones emitidas antes
 * de este cambio (sin `typ` ni `tv`) para no cerrar la sesión de todos al
 * desplegar: duran como máximo JWT_EXPIRES_IN y se tratan como tv = 0.
 * Nunca acepta tokens de 2FA ni de formulario público.
 */
export function isSessionPayload(payload: unknown): payload is SessionTokenPayload {
  if (!payload || typeof payload !== 'object') return false;
  const p = payload as Record<string, unknown>;
  if ('stage' in p || 'scope' in p || 'aud' in p) return false;
  if (p.typ !== undefined && p.typ !== SESSION_TOKEN_TYPE) return false;
  if (!Number.isSafeInteger(p.sub) || (p.sub as number) <= 0) return false;
  if (typeof p.role !== 'string' || typeof p.email !== 'string') return false;
  if (p.tv !== undefined && !Number.isSafeInteger(p.tv)) return false;
  return true;
}
