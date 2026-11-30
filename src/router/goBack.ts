import type { NavigateFunction } from "react-router-dom";

/**
 * Cerrar un formulario/editor: si se llegó desde otra pantalla de la app,
 * vuelve atrás en el historial (conserva sección, proyecto y carpeta que
 * viven en la URL). Si se abrió directo (recarga o enlace, `key === "default"`),
 * va a la pantalla de inicio del rol.
 */
export function goBack(navigate: NavigateFunction, locationKey: string, fallback: string) {
  if (locationKey !== "default") navigate(-1);
  else navigate(fallback, { replace: true });
}
