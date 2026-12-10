// Filas y columnas del reporte xlsx.
//
// Formato "una fila por entrada": cada envío ocupa tantas filas como la
// mayor cantidad de entradas de sus subformularios (o de actividades citadas
// en un Cumplimiento). En cada fila:
// - ID, Fecha y Usuario del envío se repiten, para que la fila se entienda sola;
// - los demás campos generales solo salen en la primera fila del envío;
// - cada subformulario pone su entrada N en la fila N (columna por campo);
// - Planeación: Estado y Fecha cumplimiento de la actividad de esa fila;
// - Cumplimiento: la actividad N (texto y fecha de planeación) en la fila N.

import {
  activityKeysOf,
  formatSubformCell,
  getSubformInnerFields,
  parseSubformEntries,
  stringifyCell,
  type ReportWidget,
} from './report-columns';

/** Datos de una fila: el envío y qué fila suya es (0 = la primera). */
export type ReportRowInput = {
  id: string;
  serialNumber?: number | null;
  data?: Record<string, unknown>;
  submittedAt?: Date | string | null;
  userName?: string;
  row: number;
};

export type ReportColumn = {
  header: string;
  key: string;
  value: (r: ReportRowInput) => string;
  /** Celdas con saltos de línea reales (textarea). */
  wrapText?: boolean;
};

/** Texto de una actividad y cuándo se planeó (ver ActivityReportService). */
export type ActivityInfo = { text: string; plannedAt: Date };

/** Lo que el reporte sabe de Planeación / Cumplimiento. */
export type ActivityColumnsContext = {
  /** widgetId (pending_activity) → (llave → actividad). */
  labels?: Map<string, Map<string, ActivityInfo>>;
  /** Subformularios de la Planeación que son listas de actividades. */
  plannedSubforms?: Set<string>;
  /** llave de actividad → fecha en que se cumplió. */
  completedAt?: Map<string, Date>;
};

const TZ = 'America/Bogota';
export const fmtDate = (d: Date | string) =>
  new Date(d).toLocaleDateString('es-CO', { timeZone: TZ });
const fmtDateTime = (d: Date | string) =>
  new Date(d).toLocaleString('es-CO', { timeZone: TZ });

const isEntryWidget = (f: ReportWidget) =>
  (f.type === 'subform' && getSubformInnerFields(f).length > 0) || f.type === 'pending_activity';

/** Cuántas filas ocupa un envío: la mayor cantidad de entradas (mínimo 1). */
export function reportRowCount(fields: ReportWidget[], data?: Record<string, unknown>): number {
  let n = 1;
  for (const f of fields) {
    if (!isEntryWidget(f)) continue;
    const v = data?.[f.id];
    const count = f.type === 'subform' ? parseSubformEntries(v).length : activityKeysOf(v).length;
    if (count > n) n = count;
  }
  return n;
}

function baseColumns(): ReportColumn[] {
  return [
    {
      header: 'N° Registro',
      key: '__serial',
      value: (r) => (typeof r.serialNumber === 'number' ? String(r.serialNumber) : ''),
    },
    { header: 'ID', key: '__id', value: (r) => r.id },
    {
      header: 'Fecha',
      key: '__fecha',
      value: (r) => (r.submittedAt ? fmtDateTime(r.submittedAt) : ''),
    },
    { header: 'Usuario', key: '__usuario', value: (r) => r.userName ?? '' },
  ];
}

function subformColumns(f: ReportWidget, ctx: ActivityColumnsContext): ReportColumn[] {
  const cols: ReportColumn[] = getSubformInnerFields(f).map((field) => ({
    header: `${f.label} - ${field.label}`,
    key: `${f.id}::${field.id}`,
    value: (r) => formatSubformCell(parseSubformEntries(r.data?.[f.id])[r.row]?.[field.id]),
  }));
  if (!ctx.plannedSubforms?.has(f.id)) return cols;

  // Planeación: la llave de la actividad es `<idEnvío>:<fila>`.
  const doneAt = (r: ReportRowInput) =>
    parseSubformEntries(r.data?.[f.id])[r.row]
      ? (ctx.completedAt?.get(`${r.id}:${r.row}`) ?? null)
      : undefined;
  cols.push(
    {
      header: `${f.label} - Estado`,
      key: `${f.id}::__estado`,
      value: (r) => {
        const d = doneAt(r);
        return d === undefined ? '' : d ? 'Completada' : 'Pendiente';
      },
    },
    {
      header: `${f.label} - Fecha cumplimiento`,
      key: `${f.id}::__cumplida`,
      value: (r) => {
        const d = doneAt(r);
        return d ? fmtDate(d) : '';
      },
    },
  );
  return cols;
}

function pendingActivityColumns(f: ReportWidget, ctx: ActivityColumnsContext): ReportColumn[] {
  const info = (r: ReportRowInput) => {
    const key = activityKeysOf(r.data?.[f.id])[r.row];
    if (!key) return undefined;
    // Sin datos: la planeación se eliminó o ya no tiene esa fila.
    return ctx.labels?.get(f.id)?.get(key) ?? null;
  };
  return [
    {
      header: f.label,
      key: f.id,
      value: (r) => {
        const a = info(r);
        return a === undefined ? '' : a ? a.text : 'Actividad no encontrada';
      },
    },
    {
      header: `${f.label} - Fecha planeación`,
      key: `${f.id}::__planeada`,
      value: (r) => {
        const a = info(r);
        return a ? fmtDate(a.plannedAt) : '';
      },
    },
  ];
}

/** Columnas del reporte en el orden del formulario, precedidas de N° Registro/ID/Fecha/Usuario. */
export function buildReportColumns(
  fields: ReportWidget[],
  ctx: ActivityColumnsContext = {},
): ReportColumn[] {
  const cols = baseColumns();
  for (const f of fields) {
    if (f.type === 'pending_activity') {
      cols.push(...pendingActivityColumns(f, ctx));
    } else if (f.type === 'subform' && getSubformInnerFields(f).length > 0) {
      cols.push(...subformColumns(f, ctx));
    } else {
      // Campo general: solo en la primera fila del envío.
      cols.push({
        header: f.label,
        key: f.id,
        value: (r) => (r.row === 0 ? stringifyCell(r.data?.[f.id]) : ''),
        wrapText: f.type === 'textarea',
      });
    }
  }
  return cols;
}
