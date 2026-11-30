/**
 * "Volver a donde estaba" tras perder la sesión (token vencido, 401, cierre
 * por inactividad). La ruta viaja en `?returnTo=` hasta el login y, al entrar
 * de nuevo, se navega ahí en vez de a la pantalla inicial.
 */

const AUTH_PATHS = [
  "/login",
  "/consientify/login",
  "/register",
  "/forgot-password",
  "/reset-password",
];

/**
 * Solo rutas internas: empiezan con "/" pero no con "//" ni "/\" (que el
 * navegador trata como otro host) y no son pantallas de autenticación.
 * Evita un open-redirect si alguien manipula el parámetro.
 */
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return null;
  }
  const path = value.split(/[?#]/)[0];
  if (path === "/" || AUTH_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  return value;
}

/** `loginPath?returnTo=<ruta actual>` (o solo `loginPath` si no aplica). */
export function loginUrlWithReturn(loginPath: string, current: string): string {
  const back = safeReturnTo(current);
  return back ? `${loginPath}?returnTo=${encodeURIComponent(back)}` : loginPath;
}

/** Ruta actual del navegador (path + query). */
export function currentLocation(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname + window.location.search;
}
