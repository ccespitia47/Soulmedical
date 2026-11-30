import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Mantiene un valor que vive en un store (Zustand) reflejado en la URL
 * (`?clave=valor`), para que recargar la página conserve la selección
 * (proyecto, carpeta…). Al montar, si la URL trae valor y el store está
 * vacío, lo restaura; después, cada cambio del store se escribe en la URL.
 */
export function useUrlSync(
  key: string,
  value: string | null | undefined,
  restore: (v: string) => void,
) {
  const [params, setParams] = useSearchParams();
  const hydrated = useRef(false);

  // URL → store (una vez, al montar).
  useEffect(() => {
    const fromUrl = params.get(key);
    if (fromUrl && !value) restore(fromUrl);
    // Solo al montar: después manda el store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // store → URL.
  useEffect(() => {
    // El primer render aún trae el valor previo a la restauración: no se
    // escribe para no borrar el parámetro que se acaba de leer.
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    setParams(
      () => {
        // URL actual (no el `prev` del render): ver useUrlParam.
        const p = new URLSearchParams(window.location.search);
        const current = p.get(key) ?? "";
        const next = value ?? "";
        if (current === next) return p;
        if (next) p.set(key, next);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  }, [key, value, setParams]);
}
