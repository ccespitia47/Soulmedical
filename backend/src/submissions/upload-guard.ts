import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Reglas de las subidas públicas (`/submissions/uploads`): qué tipos se
 * rechazan y cómo se firma el permiso de borrado.
 *
 * El borrado es público (quien llena un formulario por enlace no tiene
 * sesión), así que solo puede borrar quien recibió el `deleteToken` al subir:
 * un HMAC del fileId con JWT_SECRET. Sin él, cualquiera podía borrar firmas
 * y fotos de envíos ajenos conociendo el id.
 */

/** Solo se pueden borrar archivos recién subidos (antes de enviar el formulario). */
export const DELETE_WINDOW_MS = 24 * 60 * 60 * 1000;

// Tipos que el navegador puede ejecutar o abrir como página si se sirven
// desde nuestro dominio (XSS), y ejecutables de Windows/scripts.
const BLOCKED_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'application/ecmascript',
  'text/xml',
  'application/xml',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-msi',
  'application/x-sh',
  'application/x-bat',
  'application/java-archive',
  'application/hta',
]);

const BLOCKED_EXTENSIONS = new Set([
  'html', 'htm', 'xhtml', 'shtml', 'svg', 'svgz', 'xml', 'js', 'mjs', 'cjs',
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'dll', 'ps1', 'psm1',
  'vbs', 'vbe', 'wsf', 'hta', 'sh', 'jar', 'lnk', 'reg',
]);

export function isBlockedUpload(mimetype: string | undefined, filename: string | undefined): boolean {
  const mime = (mimetype ?? '').split(';')[0].trim().toLowerCase();
  if (BLOCKED_MIMES.has(mime)) return true;
  const name = (filename ?? '').trim().toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1) : '';
  return BLOCKED_EXTENSIONS.has(ext);
}

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET no configurado');
  return s;
}

export function signDeleteToken(fileId: string): string {
  return createHmac('sha256', secret()).update(`upload-delete:${fileId}`).digest('base64url');
}

export function isValidDeleteToken(fileId: string, token: string | undefined): boolean {
  if (!token) return false;
  const expected = Buffer.from(signDeleteToken(fileId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
