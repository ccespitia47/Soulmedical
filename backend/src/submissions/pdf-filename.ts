import { snapshotEmailTemplates } from '../email/email-templates';
import {
  buildPlaceholderValues,
  renderPdfFilename,
  systemPlaceholderValues,
  type PlaceholderWidget,
} from '../forms/placeholder-values';

type FormLike = {
  schema?: unknown;
  emailTemplate?: Record<string, unknown> | null;
  emailTemplates?: Record<string, unknown>[] | null;
};

/** Patrón `pdfFilename` configurado: el de la primera notificación activa que lo tenga. */
export function configuredPdfPattern(form: FormLike): string | null {
  const templates = snapshotEmailTemplates(form);
  const withName = (t: Record<string, unknown>) =>
    typeof t.pdfFilename === 'string' && t.pdfFilename.trim() !== '';
  const tpl = templates.find((t) => t.enabled === true && withName(t)) ?? templates.find(withName);
  return tpl ? String(tpl.pdfFilename) : null;
}

/**
 * Nombre del PDF de un envío al descargarlo. Se calcula en el servidor con el
 * patrón configurado en el formulario (Config → Email → nombre del PDF) y los
 * datos del envío, así vale también para envíos por enlace público y tareas,
 * que no guardaban el nombre. Si no hay patrón: el nombre guardado al enviar,
 * y si tampoco, `fallback`.
 */
export function submissionPdfFilename(
  form: FormLike,
  sub: { data?: Record<string, unknown> | null; pdfFilename?: string | null; serialNumber?: number | null },
  fallback: string,
): string {
  const pattern = configuredPdfPattern(form);
  if (!pattern) return sub.pdfFilename || fallback;
  const widgets = ((form.schema ?? {}) as { widgets?: PlaceholderWidget[] }).widgets ?? [];
  const { labeledValues } = buildPlaceholderValues(widgets, sub.data ?? {}, systemPlaceholderValues(sub));
  return renderPdfFilename(pattern, labeledValues, sub.pdfFilename || fallback);
}

/**
 * Nombres únicos dentro del ZIP: un patrón sin campo variable (p. ej. el
 * default "formulario.pdf") repetía el mismo nombre y al descomprimir solo
 * quedaba uno o el descompresor fallaba. Repetidos → "nombre (2).pdf", …
 */
export function uniqueFilenames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count === 1) return name;
    const dot = name.toLowerCase().endsWith('.pdf') ? name.length - 4 : name.length;
    let candidate = `${name.slice(0, dot)} (${count})${name.slice(dot)}`;
    while (seen.has(candidate.toLowerCase())) candidate = `${name.slice(0, dot)} (${count}b)${name.slice(dot)}`;
    seen.set(candidate.toLowerCase(), 1);
    return candidate;
  });
}
