import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  ActivityReportService,
  activityDisplay,
  activityKeys,
  type ActivityInfo,
} from './activity-report.service';
import { PENDING_ACTIVITY_WIDGET } from './planning.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FormSubmission, FormSubmissionDocument } from './form-submission.schema';
import { FormsService } from '../forms/forms.service';
import { UsersService } from '../users/users.service';

export type RecordRow = {
  id: string;
  // Consecutivo por formulario; null solo en registros viejos sin numerar.
  serialNumber: number | null;
  submittedAt: Date;
  userName: string;
  summary: Record<string, string>;
  hasPdf: boolean;
};

export type RecordsPage = {
  data: RecordRow[];
  total: number;
  page: number;
  limit: number;
};

// Widgets cuyo valor NO se resume en la tabla (no aportan como columna).
const SUMMARY_SKIP = new Set(['header', 'html_block', 'signature', 'photo']);
// Máximo de columnas resumen a devolver (además de Fecha y Usuario).
const MAX_SUMMARY_COLS = 4;

@Injectable()
export class RecordsService {
  constructor(
    @InjectModel(FormSubmission.name)
    private readonly submissionModel: Model<FormSubmissionDocument>,
    private readonly formsService: FormsService,
    private readonly usersService: UsersService,
    // Opcional: los specs construyen el service sin él.
    @Optional() private readonly activityReport?: ActivityReportService,
  ) {}

  async listByForm(
    formId: string,
    opts: { page: number; limit: number; from?: string; to?: string; search?: string },
  ): Promise<RecordsPage> {
    const form = await this.formsService.findOne(formId);
    if (!form) throw new NotFoundException(`Formulario ${formId} no encontrado`);

    // Preparar mapa widgetId → label solo para las primeras N columnas útiles.
    const widgets = ((form.schema as { widgets?: Array<{ id: string; type: string; label?: string }> }).widgets ?? [])
      .filter((w) => w.label && !SUMMARY_SKIP.has(w.type))
      .slice(0, MAX_SUMMARY_COLS);

    const query: Record<string, unknown> = {
      formId,
      // Excluye los eliminados por soft delete. Se conservan en Mongo por
      // trazabilidad pero nunca deben aparecer en el listado ni en Excel.
      deletedAt: null,
    };
    if (opts.from || opts.to) {
      const range: Record<string, Date> = {};
      if (opts.from) range.$gte = new Date(opts.from);
      if (opts.to) range.$lte = new Date(opts.to + 'T23:59:59.999Z');
      query.submittedAt = range;
    }
    if (opts.search && opts.search.trim()) {
      // Búsqueda simple: cualquier valor del data.* contiene el texto.
      // Mongo no permite $regex sobre valores mixtos → usamos $text si el
      // formulario tiene índice de texto; si no, filtramos post-fetch.
      // Por simplicidad y como los formularios son pequeños (<10k), filtramos
      // aquí en memoria después de traer la página.
    }

    const skip = (opts.page - 1) * opts.limit;
    const [docs, total] = await Promise.all([
      this.submissionModel
        .find(query)
        .sort({ submittedAt: -1 })
        .skip(skip)
        .limit(opts.limit)
        .lean() as unknown as Promise<Array<FormSubmissionDocument & { data: Record<string, unknown> }>>,
      this.submissionModel.countDocuments(query),
    ]);

    // Filtro por texto post-fetch: busca en el ID exacto (útil para pegar un
    // uuid) y también dentro de cualquier valor del data (búsqueda parcial).
    const needle = opts.search?.trim().toLowerCase() ?? '';
    const filtered = needle
      ? docs.filter((d) => {
          const id = String((d as any)._id ?? '').toLowerCase();
          if (id === needle || id.includes(needle)) return true;
          // Buscar por N° de registro exacto ("12" o "#12").
          if (String(d.serialNumber ?? '') === needle.replace(/^#/, '')) return true;
          return Object.values(d.data ?? {}).some((v) =>
            String(v ?? '').toLowerCase().includes(needle),
          );
        })
      : docs;

    const userIds = Array.from(new Set(filtered.map((d) => (d as any).submittedById).filter(Boolean))) as number[];
    const userMap = await this.usersService.findByIds(userIds);

    // "Actividades pendientes" guarda llaves internas: se muestran legibles.
    const activityLabels = new Map<string, Map<string, ActivityInfo>>();
    for (const w of widgets) {
      if (w.type !== PENDING_ACTIVITY_WIDGET || !this.activityReport) continue;
      const keys = [...new Set(filtered.flatMap((d) => activityKeys(d.data?.[w.id])))];
      if (keys.length) activityLabels.set(w.id, await this.activityReport.resolveLabels(w, keys));
    }

    const data: RecordRow[] = filtered.map((d) => {
      const summary: Record<string, string> = {};
      for (const w of widgets) {
        const raw = d.data?.[w.id];
        const labels = activityLabels.get(w.id);
        summary[w.label ?? w.id] = labels
          ? activityKeys(raw).map((k) => activityDisplay(labels.get(k))).join(' | ')
          : raw == null ? '' : String(raw);
      }
      const uid = (d as any).submittedById as number | null;
      return {
        id: String((d as any)._id),
        serialNumber: typeof d.serialNumber === 'number' ? d.serialNumber : null,
        submittedAt: d.submittedAt,
        userName: uid && userMap[uid] ? userMap[uid].name : '—',
        summary,
        hasPdf: !!(d as any).templateSnapshot,
      };
    });

    return { data, total, page: opts.page, limit: opts.limit };
  }

  /**
   * "Elimina" una submission: soft delete (marca deletedAt + quién + motivo).
   * El registro permanece en Mongo para trazabilidad. Todas las queries de
   * la app filtran por `deletedAt: null` así que desaparece del listado y
   * del Excel. Devuelve datos mínimos (formId, nombre) para audit.
   *
   * Idempotente: si ya estaba eliminado, no-op (devuelve la info igual).
   */
  async deleteOne(
    id: string,
    actor: { userId: number; reason: string },
  ): Promise<{ formId: string; formName: string }> {
    const sub = await this.submissionModel
      .findById(id)
      .select('formId deletedAt')
      .lean();
    if (!sub) throw new NotFoundException('Registro no encontrado');
    const form = await this.formsService.findOne(sub.formId);

    if (!(sub as { deletedAt?: Date | null }).deletedAt) {
      await this.submissionModel
        .findByIdAndUpdate(id, {
          deletedAt: new Date(),
          deletedById: actor.userId,
          deletedReason: actor.reason,
        })
        .exec();
    }

    return { formId: sub.formId, formName: form?.name ?? '(formulario eliminado)' };
  }
}
