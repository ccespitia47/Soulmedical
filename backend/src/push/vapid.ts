import { createECDH } from 'node:crypto';

/**
 * Claves VAPID. Solo se configura la PRIVADA en backend/.env; la pública se
 * deriva de ella, así nunca quedan desparejadas (el error típico al copiar
 * variables: VapidPkHashMismatch y nadie recibe avisos).
 *
 *   VAPID_PRIVATE_KEY=<43 caracteres base64url>
 *   VAPID_SUBJECT=https://soulforms.com.co
 *
 * El subject DEBE ser una URL https real: Apple rechaza con 403 BadJwtToken
 * un mailto: de dominio inexistente (Chrome y Firefox sí lo aceptan).
 *
 * Generar el par: npx web-push generate-vapid-keys (usar solo la privada).
 */
export type VapidConfig = { publicKey: string; privateKey: string; subject: string };

/** Quita espacios, comillas, "=" de relleno y la etiqueta si se pegó junto. */
export function normalizeVapidKey(raw: string): string {
  return raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^.*private key:\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function derivePublicKey(privateKey: string): string {
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(privateKey, 'base64url'));
  return ecdh.getPublicKey().toString('base64url');
}

/**
 * Lee la configuración del entorno. Devuelve null (push deshabilitado, la app
 * sigue funcionando igual) si falta algo o la clave es inválida.
 */
export function loadVapidConfig(env: NodeJS.ProcessEnv = process.env): VapidConfig | null {
  const rawPrivate = env.VAPID_PRIVATE_KEY;
  const subject = env.VAPID_SUBJECT?.trim();
  if (!rawPrivate || !subject) return null;

  const privateKey = normalizeVapidKey(rawPrivate);
  if (privateKey.length !== 43) {
    console.error(
      `[push] VAPID_PRIVATE_KEY inválida (largo ${privateKey.length}, se esperan 43). Push deshabilitado.`,
    );
    return null;
  }
  if (!/^https:\/\//i.test(subject)) {
    console.error('[push] VAPID_SUBJECT debe ser una URL https:// de la app. Push deshabilitado.');
    return null;
  }
  try {
    return { publicKey: derivePublicKey(privateKey), privateKey, subject };
  } catch (err) {
    console.error('[push] No se pudo derivar la clave pública VAPID:', err);
    return null;
  }
}
