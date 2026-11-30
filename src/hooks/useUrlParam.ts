import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Estado de vista guardado en la URL (`?clave=valor`) para que recargar la
 * página (F5 / Ctrl+Shift+R, también en la app instalada) vuelva a la misma
 * sección en vez de a la pantalla inicial. Usa `replace` para no llenar el
 * historial con cada cambio de pestaña.
 *
 * - `allowed`: si se pasa, un valor desconocido en la URL cae a `fallback`.
 * - Guardar `fallback` (o "") quita el parámetro para mantener la URL limpia.
 */
export function useUrlParam<T extends string>(
  key: string,
  fallback: T,
  allowed?: readonly T[],
): [T, (value: T | null) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);
  const value =
    raw !== null && raw !== "" && (!allowed || (allowed as readonly string[]).includes(raw))
      ? (raw as T)
      : fallback;

  const setValue = useCallback(
    (next: T | null) => {
      setParams(
        () => {
          // Se parte de la URL ACTUAL, no del `prev` del render: React Router
          // no encadena dos setSearchParams seguidos (p. ej. cambiar carpeta y
          // limpiar formulario) y el segundo pisaba al primero.
          const p = new URLSearchParams(window.location.search);
          if (next === null || next === "" || next === fallback) p.delete(key);
          else p.set(key, next);
          return p;
        },
        { replace: true },
      );
    },
    [key, fallback, setParams],
  );

  return [value, setValue];
}
