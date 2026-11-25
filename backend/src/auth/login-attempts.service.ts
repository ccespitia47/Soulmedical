import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60_000;
/** Tope de claves en memoria (evita que un atacante llene la RAM con emails inventados). */
const MAX_KEYS = 10_000;

/**
 * Límite de intentos FALLIDOS por cuenta (email en el login, id de usuario en
 * el 2FA), independiente de la IP. El throttle por IP no protege una cuenta
 * concreta: un atacante puede rotar IPs, y antes de `trust proxy` todo el
 * tráfico salía con la IP de Caddy.
 *
 * 10 fallos en 15 min bloquean ese identificador hasta que pase la ventana.
 * Un acierto borra el contador. En memoria: el backend es un solo proceso y
 * reiniciarlo limpia los contadores, que es aceptable para este control.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly failures = new Map<string, { count: number; firstAt: number }>();

  /** Lanza 429 si el identificador está bloqueado. */
  assertAllowed(key: string): void {
    const entry = this.current(key);
    if (entry && entry.count >= MAX_FAILURES) {
      throw new HttpException(
        'Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(key: string): void {
    const entry = this.current(key);
    if (entry) {
      entry.count += 1;
      return;
    }
    if (this.failures.size >= MAX_KEYS) this.prune();
    this.failures.set(key, { count: 1, firstAt: Date.now() });
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  private current(key: string) {
    const entry = this.failures.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.firstAt > WINDOW_MS) {
      this.failures.delete(key);
      return undefined;
    }
    return entry;
  }

  private prune(): void {
    const now = Date.now();
    for (const [k, v] of this.failures) {
      if (now - v.firstAt > WINDOW_MS) this.failures.delete(k);
    }
    // Si sigue lleno, se descarta el más viejo (orden de inserción del Map).
    if (this.failures.size >= MAX_KEYS) {
      const oldest = this.failures.keys().next().value;
      if (oldest !== undefined) this.failures.delete(oldest);
    }
  }
}

export const loginKey = (email: string) => `login:${(email ?? '').trim().toLowerCase()}`;
export const twoFactorKey = (userId: number) => `2fa:${userId}`;
