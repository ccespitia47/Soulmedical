/**
 * Lee todos los valores de un <form> como texto. Los campos que emiten
 * varios valores con el mismo `name` (casillas, desplegable múltiple) se
 * unen con coma: `FormData.get` devuelve solo el primero y un `forEach`
 * deja solo el último, así que las reglas veían una sola opción marcada.
 */
export function readFormValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  new FormData(form).forEach((v, k) => {
    const s = typeof v === "string" ? v : "";
    if (!(k in out)) out[k] = s;
    else if (s !== "") out[k] = out[k] === "" ? s : `${out[k]},${s}`;
  });
  return out;
}

export function sameValues(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/**
 * Validación nativa (obligatorio, formato de correo, etc.) ignorando los
 * campos dentro de un contenedor `data-rule-hidden`. Se usa con `noValidate`
 * en los formularios que dejan montados los campos ocultos por reglas: el
 * navegador bloquearía el envío por un obligatorio que el usuario no ve.
 * Devuelve false (y muestra el aviso del navegador) en el primer inválido.
 */
export function reportVisibleValidity(form: HTMLFormElement): boolean {
  for (const el of Array.from(form.elements)) {
    const field = el as HTMLInputElement;
    if (typeof field.checkValidity !== "function") continue;
    if (field.closest("[data-rule-hidden]")) continue;
    if (!field.checkValidity()) {
      field.reportValidity();
      return false;
    }
  }
  return true;
}
