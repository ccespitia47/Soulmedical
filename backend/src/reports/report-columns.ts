// Utilidades del reporte xlsx: lectura de valores y selección de campos.
// El armado de filas y columnas está en report-rows.ts.
//
// El widget `subform` guarda en `submission.data[widgetId]` un string JSON con
// un arreglo de entradas, cada una keyed por el id de los campos internos. Los
// campos internos multi-valor (checkbox) guardan a su vez un arreglo JSON.

export type ReportWidget = {
  id: string;
  label: string;
  type: string;
  config?: Record<string, unknown>;
};

type SubformInnerField = { id: string; label: string; type?: string };

/** Convierte un valor arbitrario en texto plano para una celda. */
export function stringifyCell(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Aplana el valor de un campo interno del subformulario. Los campos multi-valor
 * (checkbox / multi-select) llegan como un arreglo JSON string; el resto llega
 * como string plano.
 */
export function formatSubformCell(raw: unknown): string {
  if (raw == null) return '';
  const s = typeof raw === 'string' ? raw : String(raw);
  const t = s.trim();
  if (t.startsWith('[') && t.endsWith(']')) {
    try {
      const parsed: unknown = JSON.parse(t);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x)).join(', ');
    } catch {
      // No era JSON; se devuelve tal cual.
    }
  }
  return s;
}

/** Parsea el valor crudo de un subformulario a su arreglo de entradas. */
export function parseSubformEntries(raw: unknown): Record<string, string>[] {
  if (Array.isArray(raw)) return raw as Record<string, string>[];
  if (typeof raw !== 'string') return [];
  const t = raw.trim();
  if (!t) return [];
  try {
    const parsed: unknown = JSON.parse(t);
    return Array.isArray(parsed) ? (parsed as Record<string, string>[]) : [];
  } catch {
    return [];
  }
}

/** Lee los campos internos definidos en el esquema de un subformulario. */
export function getSubformInnerFields(widget: ReportWidget): SubformInnerField[] {
  const fields = widget.config?.fields;
  if (!Array.isArray(fields)) return [];
  return fields
    .filter(
      (x): x is SubformInnerField =>
        !!x &&
        typeof x === 'object' &&
        typeof (x as { id?: unknown }).id === 'string' &&
        typeof (x as { label?: unknown }).label === 'string',
    )
    .map((x) => ({ id: x.id, label: x.label, type: x.type }));
}

/** Separador de los ids de campos internos: `subformId::fieldId`. */
export const SUBFORM_FIELD_SEP = '::';

/**
 * Widgets a exportar según lo que eligió el usuario, en el orden del
 * formulario. Acepta el id del widget (todo el widget, incluido un
 * subformulario completo) o `subformId::fieldId` para elegir campos sueltos
 * de un subformulario; en ese caso el subformulario se exporta solo con esos
 * campos. Con `allIfEmpty` y sin selección se exporta todo.
 */
export function selectReportFields(
  widgets: ReportWidget[],
  fieldIds: string[],
  allIfEmpty = false,
): ReportWidget[] {
  const requested = new Set(fieldIds);
  const all = allIfEmpty && requested.size === 0;
  const out: ReportWidget[] = [];
  for (const w of widgets) {
    if (!w?.id || !w.label || NON_DATA_TYPES.has(w.type)) continue;
    const isSubform = w.type === 'subform' && Array.isArray(w.config?.fields);
    if (!isSubform) {
      if (all || requested.has(w.id)) out.push(w);
      continue;
    }
    const whole = all || requested.has(w.id);
    const picked = (w.config!.fields as Array<{ id?: unknown; type?: unknown }>).filter(
      (f) =>
        typeof f?.id === 'string' &&
        !NON_DATA_TYPES.has(String(f.type ?? '')) &&
        (whole || requested.has(`${w.id}${SUBFORM_FIELD_SEP}${f.id}`)),
    );
    // Subformulario sin campos definidos: se exporta como una columna.
    if (whole && (w.config!.fields as unknown[]).length === 0) out.push(w);
    else if (picked.length > 0) out.push({ ...w, config: { ...w.config, fields: picked } });
  }
  return out;
}

/**
 * Widgets que no guardan datos (encabezados, bloques HTML, imágenes y videos
 * fijos del formulario): no van al reporte. En subformularios el bloque HTML
 * se llama `htmlblock`.
 */
export const NON_DATA_TYPES = new Set(['header', 'html_block', 'htmlblock', 'image', 'video']);

/** Llaves de actividades guardadas por el widget pending_activity. */
export function activityKeysOf(value: unknown): string[] {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];
}
