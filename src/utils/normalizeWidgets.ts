import type { WidgetInstance } from "../types/widget.types";

/**
 * Garantiza que cada widget tenga `config` como objeto. Hay widgets guardados
 * (formularios antiguos y tareas creadas a partir de ellos) con config
 * undefined/null; los renders leen `widget.config.X` y la pantalla caía en el
 * ErrorBoundary ("Cannot read properties of undefined (reading 'allowCamera')").
 */
export const normalizeWidget = (w: WidgetInstance): WidgetInstance =>
  w.config ? w : { ...w, config: {} };

export const normalizeWidgets = (ws: WidgetInstance[] | null | undefined): WidgetInstance[] =>
  (ws ?? []).map(normalizeWidget);
