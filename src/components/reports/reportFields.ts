import type { WidgetInstance } from "../../types/widget.types";

/** Separador de los ids de campos internos (`subformId::fieldId`), igual que el servidor. */
export const SUBFORM_FIELD_SEP = "::";

/** Opción del selector de columnas del reporte Excel. */
export type ReportFieldOption = {
  id: string;
  label: string;
  type: string;
  /** Nombre del subformulario al que pertenece (campos internos). */
  group?: string;
};

type InnerField = { id?: unknown; label?: unknown; type?: unknown };

/**
 * Widgets que no guardan datos (encabezado, bloque HTML, imagen y video
 * fijos): no se ofrecen para el Excel. Igual que NON_DATA_TYPES del servidor.
 */
const NON_DATA_TYPES = new Set(["header", "html_block", "htmlblock", "image", "video"]);

/**
 * Campos exportables del formulario. Un subformulario se despliega en sus
 * campos internos (`subformId::fieldId`) para poder elegirlos uno a uno; si no
 * tiene campos definidos se ofrece completo, como un campo más.
 */
export function reportFieldOptions(widgets: WidgetInstance[]): ReportFieldOption[] {
  const out: ReportFieldOption[] = [];
  for (const w of widgets) {
    const label = w.label?.trim();
    if (!label || NON_DATA_TYPES.has(w.type)) continue;
    const inner = (w.type === "subform" && Array.isArray(w.config?.fields)
      ? (w.config.fields as InnerField[])
      : []
    ).filter(
      (f): f is { id: string; label: string; type?: unknown } =>
        typeof f?.id === "string" &&
        typeof f.label === "string" &&
        f.label.trim() !== "" &&
        !NON_DATA_TYPES.has(String(f.type ?? "")),
    );
    if (inner.length === 0) {
      // Un subformulario cuyos campos son solo encabezados/HTML no aporta datos.
      const onlyNonData =
        w.type === "subform" && Array.isArray(w.config?.fields) && w.config.fields.length > 0;
      if (!onlyNonData) out.push({ id: w.id, label, type: w.type });
      continue;
    }
    for (const f of inner) {
      out.push({
        id: `${w.id}${SUBFORM_FIELD_SEP}${f.id}`,
        label: f.label,
        type: typeof f.type === "string" ? f.type : "",
        group: label,
      });
    }
  }
  return out;
}
