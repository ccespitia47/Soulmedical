/**
 * Validación del `endpoint` que manda el navegador al suscribirse.
 *
 * El servidor luego hace POST a esa URL, así que aceptar cualquier URL sería
 * un SSRF (un usuario podría hacer que el backend le pegue a servicios de la
 * red interna). Solo se aceptan https a los servicios push conocidos.
 */
const ALLOWED_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);
const ALLOWED_SUFFIXES = ['.notify.windows.com', '.push.apple.com'];

export const MAX_ENDPOINT_LENGTH = 1024;
export const MAX_KEY_LENGTH = 256;

export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT_LENGTH) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) {
    return false;
  }
  const host = url.hostname.toLowerCase();
  return (
    ALLOWED_HOSTS.has(host) || ALLOWED_SUFFIXES.some((s) => host.endsWith(s))
  );
}

/** Nombre legible del servicio push, para el resultado de "Enviarme una prueba". */
export function pushServiceName(endpoint: string): string {
  const host = new URL(endpoint).hostname;
  if (host.endsWith('apple.com')) return 'Apple';
  if (host.endsWith('googleapis.com')) return 'Chrome/Android';
  if (host.endsWith('mozilla.com')) return 'Firefox';
  if (host.endsWith('windows.com')) return 'Windows';
  return host;
}
