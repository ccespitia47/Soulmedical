import { useEffect, useRef, type RefObject } from "react";
import { readFormValues } from "../utils/formValues";

/**
 * Lee el formulario al montarse y cada vez que cambia `key`, sin esperar a
 * que el usuario toque un campo. Las reglas se calculan con los valores que
 * llegan por el onChange del <form>; sin esta lectura no ven los valores
 * predeterminados, los prellenados de una tarea ni los de un campo que una
 * regla acaba de mostrar.
 *
 * `key` debe cambiar cuando el formulario termina de cargar y cuando cambia
 * el conjunto de campos ocultos.
 */
export function useFormValuesSync(
  formRef: RefObject<HTMLFormElement | null>,
  onValues: (values: Record<string, string>) => void,
  key: string,
) {
  // Siempre el callback más reciente, sin volver a leer el formulario cada
  // vez que la página crea una función nueva.
  const cb = useRef(onValues);
  useEffect(() => {
    cb.current = onValues;
  });
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const form = formRef.current;
      if (form?.isConnected) cb.current(readFormValues(form));
    });
    return () => cancelAnimationFrame(id);
  }, [formRef, key]);
}

/** Clave estable del conjunto de ocultos, para usar en `key`. */
export const hiddenKey = (hidden: Set<string>): string => [...hidden].sort().join("|");
