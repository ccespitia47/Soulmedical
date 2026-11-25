import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * Caddy (mismo servidor) reenvía a localhost:3001 y pone X-Forwarded-For.
 * Confiar solo en loopback hace que req.ip sea la IP real del cliente: sin
 * esto el rate limit veía a TODOS los usuarios como una sola IP (la de Caddy)
 * y rechazaba peticiones legítimas con 429. Una conexión directa desde la LAN
 * no es loopback, así que no puede falsificar la cabecera.
 */
export function applyTrustProxy(app: NestExpressApplication): void {
  app.set('trust proxy', 'loopback');
}
