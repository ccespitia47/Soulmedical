// Búsqueda del enlace compartido (público, sin sesión): qué se devuelve.
//
// Quien tiene el enlace no debe poder listar envíos completos de otro
// formulario (firmas, documentos, datos clínicos). Solo se devuelven las
// columnas que el propio widget usa, y solo cuando se escriben al menos
// SHARE_SEARCH_MIN_CHARS caracteres (sin texto no hay lista).

export const SHARE_SEARCH_MIN_CHARS = 3;
export const SHARE_SEARCH_LIMIT = 20;

type SearchWidgetConfig = {
  displayField?: string;
  displayColumns?: Array<{ key?: string }>;
  searchableFields?: string[];
  fieldMappings?: Array<{ sourceField?: string }>;
};

type Recipient = { type?: string; widgetId?: string; column?: string };
type TemplateLike = { recipients?: Recipient[] };

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v : null;

/**
 * Claves de la fila que el widget necesita:
 * - columnas visibles y campo a mostrar (el modal),
 * - campos buscables (lo que la persona escribe),
 * - `sourceField` de los mapeos (autollenado de otros campos),
 * - `column` de destinatarios de correo que apuntan a este widget.
 */
export function shareSearchAllowedKeys(
  widgetId: string,
  config: SearchWidgetConfig,
  emailTemplates: unknown[] = [],
): Set<string> {
  const keys = new Set<string>();
  const add = (v: unknown) => {
    const s = str(v);
    if (s) keys.add(s);
  };
  add(config.displayField);
  for (const c of config.displayColumns ?? []) add(c?.key);
  for (const f of config.searchableFields ?? []) add(f);
  for (const m of config.fieldMappings ?? []) add(m?.sourceField);
  for (const t of emailTemplates as TemplateLike[]) {
    for (const r of t?.recipients ?? []) {
      if (r?.type === 'field' && r.widgetId === widgetId) add(r.column);
    }
  }
  return keys;
}

/** Deja en cada fila solo las claves permitidas. */
export function pickShareSearchFields(
  rows: Record<string, unknown>[],
  allowed: Set<string>,
): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const k of allowed) {
      if (Object.prototype.hasOwnProperty.call(row, k)) out[k] = row[k];
    }
    return out;
  });
}
