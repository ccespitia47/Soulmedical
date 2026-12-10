/**
 * Valores de placeholders de un envío: claves `${campo}` derivadas del label
 * (camelCase canónico + legacy en minúsculas, con sufijo para labels
 * duplicados) y columnas de widgets de búsqueda (`${widget.col}`). Espeja
 * src/utils/placeholders.ts del frontend. Extraído de FormsService para
 * reutilizarlo al nombrar el PDF descargado.
 *
 * - `values`: incluye además el widget.id y la forma `${clave}` (para mappings).
 * - `labeledValues`: solo clave → valor (para interpolar textos/nombres).
 */
export type PlaceholderWidget = {
  id: string;
  type?: string;
  label?: string;
  placeholder?: string;
  config?: { displayColumns?: Array<{ key: string; label?: string }>; sheetColumns?: string[] };
};

/** Clave del consecutivo por formulario: `${serialNumber}` en plantillas. */
export const SERIAL_NUMBER_KEY = 'serialNumber';

/**
 * Valores "del sistema" de un envío (no vienen de un widget). Hoy solo el
 * consecutivo; vacío si el registro aún no tiene número.
 */
export function systemPlaceholderValues(
  sub: { serialNumber?: number | null } | null | undefined,
): Record<string, string> {
  const n = sub?.serialNumber;
  return typeof n === 'number' ? { [SERIAL_NUMBER_KEY]: String(n) } : {};
}

export function buildPlaceholderValues(
  widgets: PlaceholderWidget[],
  data: Record<string, unknown>,
  // Valores del sistema (p. ej. systemPlaceholderValues(sub)). Se aplican al
  // final: ganan sobre un widget que casualmente produzca la misma clave.
  extras: Record<string, string> = {},
): { values: Record<string, string>; labeledValues: Record<string, string> } {
  // Dos normalizadores en paralelo (espejan src/utils/placeholders.ts):
  //   - toCamelKey: la nueva canónica que ve el admin en los chips.
  //   - normalizeKey: la vieja (lowercase), que seguimos emitiendo para
  //     que plantillas creadas antes del cambio sigan resolviendo.
  const normalizeKey = (label: string): string =>
    (label ?? '').toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/gi, '');
  const MAX_AUTO = 30;
  const toCamelKey = (label: string): string => {
    const cleaned = (label ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
    const tokens = cleaned.split(/[^a-zA-Z0-9]+|(?<=[a-z])(?=[A-Z])/).filter(Boolean);
    if (tokens.length === 0) return '';
    const toCamel = (ts: string[]): string => {
      const [first, ...rest] = ts;
      return (
        first.toLowerCase() +
        rest.map((t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()).join('')
      );
    };
    const full = toCamel(tokens);
    if (full.length <= MAX_AUTO) return full;
    const kept: string[] = [tokens[0]];
    for (let i = 1; i < tokens.length; i++) {
      if (toCamel([...kept, tokens[i]]).length > MAX_AUTO) break;
      kept.push(tokens[i]);
    }
    return toCamel(kept);
  };
  // Mapa widgetId → { camelKey, legacyKey }: usa `widget.placeholder`
  // manual si existe, sino el label normalizado con sufijo numérico
  // determinístico para desambiguar labels duplicados.
  const keyById = new Map<string, { camel: string; legacy: string }>();
  // Mapa widgetId → columnas fuente (si es search): sheetColumns > displayColumns.
  const searchColsById = new Map<string, string[]>();
  {
    const used = new Map<string, number>();
    const usedLegacy = new Map<string, number>();
    const assign = (base: string, counter: Map<string, number>) => {
      const current = counter.get(base) ?? 0;
      counter.set(base, current + 1);
      return current === 0 ? base : `${base}${current}`;
    };
    for (const w of widgets) {
      if (!w.id) continue;
      const manual = (w.placeholder ?? '').trim();
      const camelBase = manual ? toCamelKey(manual) : toCamelKey(w.label ?? '');
      const legacyBase = manual ? normalizeKey(manual) : normalizeKey(w.label ?? '');
      if (!camelBase) continue;
      keyById.set(w.id, {
        camel: assign(camelBase, used),
        legacy: legacyBase ? assign(legacyBase, usedLegacy) : '',
      });
      if (w.type === 'search') {
        const sheetCols = w.config?.sheetColumns ?? [];
        const displayCols = w.config?.displayColumns ?? [];
        const sources = sheetCols.length > 0
          ? sheetCols
          : displayCols.map((c) => c.key).filter(Boolean);
        if (sources.length > 0) searchColsById.set(w.id, sources);
      }
    }
  }

  const values: Record<string, string> = {};
  const labeledValues: Record<string, string> = {};
  const putDual = (camelKey: string, legacyKey: string, value: string) => {
    values[camelKey] = value;
    values[`\${${camelKey}}`] = value;
    labeledValues[camelKey] = value;
    if (legacyKey && legacyKey !== camelKey) {
      values[legacyKey] = value;
      values[`\${${legacyKey}}`] = value;
      labeledValues[legacyKey] = value;
    }
  };
  for (const [widgetId, rawVal] of Object.entries(data ?? {})) {
    const str = rawVal == null ? '' : String(rawVal);
    // Compat con quien ya usa widget.id directamente como key:
    values[widgetId] = str;
    values[`\${${widgetId}}`] = str;
    const keys = keyById.get(widgetId);
    if (keys) putDual(keys.camel, keys.legacy, str);
  }

  // Expone cada columna de un widget `search` como `${widgetKey.col}`
  // (camelCase + legacy lowercase). La fila completa viaja en
  // data[`${widgetId}__row`] serializada como JSON. Espeja la lógica
  // de src/utils/placeholders.ts.
  for (const [widgetId, sources] of searchColsById) {
    const keys = keyById.get(widgetId);
    if (!keys) continue;
    const rowRaw = data?.[`${widgetId}__row`];
    let row: Record<string, unknown> = {};
    if (typeof rowRaw === 'string' && rowRaw) {
      try {
        const parsed = JSON.parse(rowRaw);
        if (parsed && typeof parsed === 'object') {
          row = parsed as Record<string, unknown>;
        }
      } catch { /* fila mal formada: columnas vacías */ }
    }
    const seen = new Set<string>();
    for (const sourceKey of sources) {
      if (!sourceKey || seen.has(sourceKey)) continue;
      seen.add(sourceKey);
      const colCamel = toCamelKey(sourceKey);
      const colLegacy = normalizeKey(sourceKey);
      if (!colCamel) continue;
      const v = row[sourceKey];
      const vs = v == null ? '' : typeof v === 'string' ? v : String(v);
      putDual(
        `${keys.camel}.${colCamel}`,
        keys.legacy && colLegacy ? `${keys.legacy}.${colLegacy}` : '',
        vs,
      );
    }
  }
  for (const [k, v] of Object.entries(extras)) {
    values[k] = v;
    values[`\${${k}}`] = v;
    labeledValues[k] = v;
  }
  return { values, labeledValues };
}

/**
 * Nombre del PDF: el patrón configurado (`pdfFilename`) con los placeholders
 * interpolados, saneado para el sistema de archivos y terminado en .pdf.
 */
export function renderPdfFilename(
  pattern: string | undefined | null,
  labeledValues: Record<string, string>,
  fallback: string,
): string {
  const configured = (pattern ?? '').trim();
  const rendered = configured
    ? configured.replace(/\$\{([^}]+)\}/g, (_, k: string) => labeledValues[k] ?? '')
    : fallback;
  const base = rendered
    .replace(/[\\/:*?"<>|\r\n]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
    .replace(/\.pdf?$/i, '')
    .trim();
  return (base || fallback.replace(/\.pdf$/i, '')) + '.pdf';
}