import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FormSubmission, FormSubmissionDocument } from './form-submission.schema';
import { Form, FormDocument } from '../forms/form.schema';
import { PENDING_ACTIVITY_WIDGET, walkPendingActivities } from './planning.service';
import { fmtDate, type ActivityInfo } from '../reports/report-rows';
export type { ActivityInfo };

// Reportes de Planeación / Cumplimiento.
//
// El widget "Actividades pendientes" guarda llaves internas
// (`<idPlaneación>:<fila>`), no el texto de la actividad. Este servicio las
// traduce al mismo texto que ve quien diligencia el Cumplimiento, y para el
// Excel de la Planeación calcula si cada actividad ya se cumplió y cuándo.

type Widget = { id: string; type: string; label?: string; config?: Record<string, unknown> };
type Sub = { _id?: unknown; data?: unknown };

export type ActivityReportContext = {
  /** widgetId (pending_activity) → (llave → texto y fecha de planeación). */
  labels: Map<string, Map<string, ActivityInfo>>;
  /** Subformularios de esta Planeación que algún Cumplimiento usa como actividades. */
  plannedSubforms: Set<string>;
  /** llave de actividad → fecha en que se cumplió. */
  completedAt: Map<string, Date>;
};

export const emptyActivityContext = (): ActivityReportContext => ({
  labels: new Map(),
  plannedSubforms: new Set(),
  completedAt: new Map(),
});

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** Llaves guardadas en el valor del widget (arreglo o JSON de arreglo). */
export function activityKeys(value: unknown): string[] {
  const v = parseJson(value);
  return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string' && k.includes(':')) : [];
}

function entryCount(value: unknown): number {
  const v = parseJson(value);
  return Array.isArray(v) ? v.length : 0;
}

/** Igual que `show()` del widget: sin imágenes/archivos y listas con coma. */
function show(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') {
    if (value.startsWith('data:') || value.startsWith('gridfs:')) return '';
    const t = value.trim();
    if (t.startsWith('[') && t.endsWith(']')) {
      const arr = parseJson(t);
      if (Array.isArray(arr)) return arr.map(String).join(', ');
    }
    return value;
  }
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

/** "Título · detalle · detalle", con los campos que muestra el widget. */
export function activityText(
  a: { index: number; fields: Record<string, unknown> },
  displayFields: string[],
): string {
  const [first, ...rest] = displayFields;
  const title = show(first ? a.fields[first] : undefined) || `Actividad ${a.index + 1}`;
  const details = rest.map((id) => show(a.fields[id])).filter(Boolean);
  return [title, ...details].join(' · ');
}

/** Para la tabla de registros: "Título · detalle (planeada 5/11/2026)". */
export function activityDisplay(a: ActivityInfo | undefined): string {
  return a ? `${a.text} (planeada ${fmtDate(a.plannedAt)})` : 'Actividad no encontrada';
}

function subformPaths(cfg: Record<string, unknown> | undefined): string[] {
  if (Array.isArray(cfg?.subformWidgetIds)) {
    return (cfg.subformWidgetIds as unknown[]).filter(
      (s): s is string => typeof s === 'string' && s !== '',
    );
  }
  return typeof cfg?.subformWidgetId === 'string' && cfg.subformWidgetId
    ? [cfg.subformWidgetId]
    : [];
}

@Injectable()
export class ActivityReportService {
  constructor(
    @InjectModel(FormSubmission.name)
    private readonly submissionModel: Model<FormSubmissionDocument>,
    @InjectModel(Form.name) private readonly formModel: Model<FormDocument>,
  ) {}

  /**
   * Recorre los envíos (por lotes) una vez y arma todo lo que el reporte
   * necesita: textos de las actividades citadas y estado de las planeadas.
   */
  async buildContext(
    formId: string,
    widgets: Widget[],
    batches: AsyncIterable<Sub[]> | Iterable<Sub[]>,
  ): Promise<ActivityReportContext> {
    const ctx = emptyActivityContext();
    const pendingWidgets = widgets.filter((w) => w.type === PENDING_ACTIVITY_WIDGET);
    const subformIds = new Set(widgets.filter((w) => w.type === 'subform').map((w) => w.id));
    ctx.plannedSubforms = subformIds.size
      ? await this.plannedSubformsOf(formId, subformIds)
      : new Set();
    if (pendingWidgets.length === 0 && ctx.plannedSubforms.size === 0) return ctx;

    const keysByWidget = new Map<string, Set<string>>(pendingWidgets.map((w) => [w.id, new Set()]));
    const plannedKeys: string[] = [];
    for await (const batch of batches) {
      for (const sub of batch) {
        const data = (sub.data ?? {}) as Record<string, unknown>;
        for (const w of pendingWidgets) {
          for (const k of activityKeys(data[w.id])) keysByWidget.get(w.id)!.add(k);
        }
        for (const sid of ctx.plannedSubforms) {
          const n = entryCount(data[sid]);
          for (let i = 0; i < n; i++) plannedKeys.push(`${String(sub._id)}:${i}`);
        }
      }
    }

    for (const w of pendingWidgets) {
      const keys = keysByWidget.get(w.id)!;
      if (keys.size) ctx.labels.set(w.id, await this.resolveLabels(w, [...keys]));
    }
    if (plannedKeys.length) ctx.completedAt = await this.completionDates(plannedKeys);
    return ctx;
  }

  /** Texto legible de llaves citadas por un widget pending_activity. */
  async resolveLabels(widget: Widget, keys: string[]): Promise<Map<string, ActivityInfo>> {
    const cfg = widget.config ?? {};
    const planningFormId = typeof cfg.planningFormId === 'string' ? cfg.planningFormId : '';
    const displayFields = Array.isArray(cfg.displayFields)
      ? (cfg.displayFields as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    const out = new Map<string, ActivityInfo>();
    const ids = [...new Set(keys.map((k) => k.split(':')[0]))];
    if (!planningFormId || ids.length === 0) return out;

    const plannings = await this.submissionModel
      .find({ _id: { $in: ids }, formId: planningFormId } as never)
      .select('data submittedAt')
      .lean();
    const wanted = new Set(keys);
    for (const p of plannings) {
      for (const path of subformPaths(cfg)) {
        const found = walkPendingActivities(
          (p.data ?? {}) as Record<string, unknown>,
          path,
          String(p._id),
          p.submittedAt,
        );
        for (const a of found) {
          if (wanted.has(a.key)) {
            out.set(a.key, { text: activityText(a, displayFields), plannedAt: a.plannedAt });
          }
        }
      }
    }
    return out;
  }

  /**
   * Subformularios (de primer nivel) de esta Planeación que algún formulario
   * de Cumplimiento activo usa como lista de actividades.
   */
  private async plannedSubformsOf(formId: string, subformIds: Set<string>): Promise<Set<string>> {
    const forms = await this.formModel
      .find({ isActive: true, 'schema.widgets.config.planningFormId': formId }, { schema: 1 })
      .lean();
    const out = new Set<string>();
    for (const f of forms) {
      const ws = ((f.schema as { widgets?: Widget[] } | undefined)?.widgets ?? []) as Widget[];
      for (const w of ws) {
        if (w?.type !== PENDING_ACTIVITY_WIDGET || w.config?.planningFormId !== formId) continue;
        for (const p of subformPaths(w.config)) if (subformIds.has(p)) out.add(p);
      }
    }
    return out;
  }

  private async completionDates(keys: string[]): Promise<Map<string, Date>> {
    const out = new Map<string, Date>();
    const CHUNK = 5000;
    for (let i = 0; i < keys.length; i += CHUNK) {
      const slice = keys.slice(i, i + CHUNK);
      const wanted = new Set(slice);
      const docs = await this.submissionModel
        .find({ completesActivities: { $in: slice }, deletedAt: null })
        .select('completesActivities submittedAt')
        .lean();
      for (const d of docs) {
        for (const k of d.completesActivities ?? []) {
          if (wanted.has(k)) out.set(k, d.submittedAt);
        }
      }
    }
    return out;
  }
}
