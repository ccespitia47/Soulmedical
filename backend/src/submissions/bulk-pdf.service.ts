import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FormSubmission, FormSubmissionDocument } from './form-submission.schema';
import { FormsService } from '../forms/forms.service';
import { FilesService } from '../files/files.service';
import { PdfRendererService } from './pdf-renderer.service';
import { UsersService } from '../users/users.service';
import { SecureDownloadsService } from '../reports/secure-downloads.service';
import { EmailService } from '../email/email.service';
import { AdminAuditService } from '../admin-audit/admin-audit.service';
import { AdminActionType, AdminActionTargetType } from '../admin-audit/admin-action.entity';
import { interpolatePdfTemplate } from './pdf-interpolator';
import { encryptedZip } from './zip-crypto';
import { submissionPdfFilename, uniqueFilenames } from './pdf-filename';
import { systemPlaceholderValues } from '../forms/placeholder-values';

const MAX_PDFS = 500;
const RENDER_CONCURRENCY = 3;
// 10 min: igual que los reportes Excel. 2 min dejaba el ZIP vencido antes
// de que el email cruzara los filtros de spam/antivirus corporativos.
const TTL_MINUTES = 10;

export async function renderInBatches<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, idx: number) => Promise<R>,
): Promise<Array<R | null>> {
  const out: Array<R | null> = new Array(items.length).fill(null);
  let cursor = 0;
  async function next(): Promise<void> {
    const i = cursor++;
    if (i >= items.length) return;
    try {
      out[i] = await worker(items[i], i);
    } catch {
      out[i] = null;
    }
    await next();
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(workers);
  return out;
}

@Injectable()
export class BulkPdfService {
  private readonly logger = new Logger(BulkPdfService.name);

  constructor(
    @InjectModel(FormSubmission.name)
    private readonly submissionModel: Model<FormSubmissionDocument>,
    private readonly formsService: FormsService,
    private readonly filesService: FilesService,
    private readonly pdfRenderer: PdfRendererService,
    private readonly usersService: UsersService,
    private readonly secureDownloads: SecureDownloadsService,
    private readonly emailService: EmailService,
    private readonly audit: AdminAuditService,
  ) {}

  /**
   * PDF de UNA plantilla (HTML con `${campo}`) para un envío, renderizado en
   * el servidor. Lo usan las tareas cuando la plantilla lleva
   * `${serialNumber}`: el navegador arma su PDF antes de conocer el número.
   */
  async renderTemplatePdf(input: {
    template: string;
    data: Record<string, unknown>;
    widgets: Array<{ id: string; type: string; label?: string }>;
    labeledValues?: Record<string, string>;
    extraValues?: Record<string, string>;
  }): Promise<Buffer> {
    const html = await interpolatePdfTemplate({ ...input, filesService: this.filesService });
    return this.pdfRenderer.htmlToPdfBuffer(html);
  }

  async request(
    formId: string,
    userId: number,
    filters: { from?: string; to?: string; q?: string; taskId?: string },
    ip: string | null,
    actor: { name: string; role: string },
  ): Promise<{ ok: boolean; count: number; message: string }> {
    const user = await this.usersService.findById(userId);
    if (!user) throw new NotFoundException('Usuario no encontrado');
    if (!user.documentNumber) {
      throw new ForbiddenException(
        'Debes configurar tu número de documento en tu perfil antes de descargar PDFs masivos (será la contraseña del ZIP).',
      );
    }

    // FormsService.findOne ya lanza NotFoundException si no existe / está inactivo.
    const form = await this.formsService.findOne(formId);

    // Query submissions con snapshot. Excluye los eliminados por soft
    // delete: si un registro fue eliminado desde el panel, no debe salir
    // ni siquiera en la descarga masiva de PDFs.
    const query: Record<string, unknown> = {
      formId,
      templateSnapshot: { $ne: null },
      deletedAt: null,
    };
    if (filters.from || filters.to) {
      const range: Record<string, Date> = {};
      if (filters.from) range.$gte = new Date(filters.from);
      if (filters.to) range.$lte = new Date(filters.to + 'T23:59:59.999Z');
      query.submittedAt = range;
    }
    if (filters.taskId) query.taskId = filters.taskId;

    let subs = (await this.submissionModel
      .find(query)
      .select('templateSnapshot pdfFilename data formId submittedAt serialNumber')
      .sort({ submittedAt: -1 })
      .limit(MAX_PDFS)
      .lean()) as unknown as Array<any>;

    if (filters.q?.trim()) {
      const needle = filters.q.toLowerCase();
      subs = subs.filter((s) =>
        Object.values(s.data ?? {}).some((v) => String(v ?? '').toLowerCase().includes(needle)),
      );
    }

    if (subs.length === 0) {
      return {
        ok: false,
        count: 0,
        message: 'No hay registros con PDF disponible en el filtro seleccionado.',
      };
    }

    this.logger.log(`[bulkPdf] Generando ${subs.length} PDFs para "${form.name}"`);

    const widgets = (form.schema as any).widgets ?? [];
    const rendered = await renderInBatches(subs, RENDER_CONCURRENCY, async (sub) => {
      const html = await interpolatePdfTemplate({
        template: sub.templateSnapshot,
        data: sub.data,
        widgets,
        filesService: this.filesService,
        extraValues: systemPlaceholderValues(sub),
      });
      const buffer = await this.pdfRenderer.htmlToPdfBuffer(html);
      const name = submissionPdfFilename(
        form as unknown as Parameters<typeof submissionPdfFilename>[0],
        sub,
        `registro_${new Date(sub.submittedAt).toISOString().slice(0, 10)}_${sub._id}.pdf`,
      );
      return { name, buffer };
    });

    const ok = rendered.filter((r): r is { name: string; buffer: Buffer } => r != null);
    // Nombres repetidos dentro del ZIP rompían la descompresión.
    const names = uniqueFilenames(ok.map((f) => f.name));
    const files = ok.map((f, i) => ({ name: names[i], buffer: f.buffer }));
    if (files.length === 0) {
      await this.audit.log({
        actor: { id: userId, name: actor.name, role: actor.role },
        action: AdminActionType.SUBMISSIONS_BULK_PDF_FAILED,
        targetType: AdminActionTargetType.FORM,
        targetId: formId,
        targetName: form.name,
        metadata: { attempted: subs.length, ip },
      });
      return { ok: false, count: 0, message: 'Ningún PDF se pudo generar. Contacta a soporte.' };
    }

    const zipBuffer = await encryptedZip(files, user.documentNumber);
    const filename = `PDFs_${sanitizeFilename(form.name)}_${new Date().toISOString().slice(0, 10)}.zip`;

    const { token, expiresAt } = await this.secureDownloads.create({
      userId,
      kind: 'bulk-pdf',
      formId,
      formName: form.name,
      encryptedBuffer: zipBuffer,
      filename,
      ttlMinutes: TTL_MINUTES,
      createdIp: ip,
    });

    await this.audit.log({
      actor: { id: userId, name: actor.name, role: actor.role },
      action: AdminActionType.SUBMISSIONS_BULK_PDF_REQUESTED,
      targetType: AdminActionTargetType.FORM,
      targetId: formId,
      targetName: form.name,
      metadata: {
        count: files.length,
        filtered: subs.length - files.length,
        tokenId: token,
        expiresAt,
        ip,
      },
    });

    const appBaseUrl = process.env.APP_BASE_URL || 'http://localhost:5173';
    const downloadUrl = `${appBaseUrl.replace(/\/$/, '')}/reports/download/${token}`;

    await this.emailService.sendReportLink({
      to: user.email,
      userName: user.name,
      formName: form.name,
      url: downloadUrl,
      expiresInMinutes: TTL_MINUTES,
      kind: 'bulk-pdf',
      count: files.length,
    });

    return {
      ok: true,
      count: files.length,
      message: `Se enviaron ${files.length} PDF(s) a ${user.email}. Revisa tu correo.`,
    };
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').slice(0, 60) || 'formulario';
}
