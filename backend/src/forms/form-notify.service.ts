import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FormsService } from './forms.service';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';
import type { EmailRecipient, EmailUserRef, SendEmailResult } from '../email/email.types';
import { snapshotEmailTemplates } from '../email/email-templates';
import { renderTemplate, validatePdfAttachments } from '../email/template-render';
import { resolveLookupRecipients } from '../email/lookup-recipients';

export type NotifyFormBody = {
  templateId?: unknown;
  formData?: unknown;
  attachments?: unknown;
};

type Template = {
  id: string;
  enabled?: boolean;
  subject?: string;
  emailBody?: string;
  senderName?: string;
  replyTo?: string;
  toRecipients?: EmailRecipient[];
  ccRecipients?: EmailRecipient[];
  bccRecipients?: EmailRecipient[];
};

const MAX_FIELDS = 1000;

/** Solo strings: el formData llega del navegador y alimenta texto/destinatarios. */
function toStringMap(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('formData inválido');
  }
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > MAX_FIELDS) throw new BadRequestException('formData demasiado grande');
  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    if (typeof v === 'string') out[k] = v;
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = String(v);
  }
  return out;
}

/**
 * Notificación por correo al enviar un formulario. Reemplaza al antiguo
 * POST /email/send, donde el navegador decidía asunto, HTML y destinatarios.
 * Ahora todo eso sale de la plantilla GUARDADA en el formulario; el navegador
 * solo aporta los valores llenados (escapados en el HTML) y los PDF.
 */
@Injectable()
export class FormNotifyService {
  constructor(
    private readonly forms: FormsService,
    private readonly users: UsersService,
    private readonly email: EmailService,
  ) {}

  async notify(
    formId: string,
    body: NotifyFormBody,
    user: { id: number; role?: string },
  ): Promise<SendEmailResult> {
    const templateId = typeof body?.templateId === 'string' ? body.templateId : '';
    if (!templateId) throw new BadRequestException('Falta templateId');
    const formData = toStringMap(body.formData);
    const attachments = validatePdfAttachments(body.attachments);

    await this.forms.assertFormAccess(formId, user);
    const form = await this.forms.findOne(formId);
    const templates = snapshotEmailTemplates(
      form as unknown as Parameters<typeof snapshotEmailTemplates>[0],
    ) as Template[];
    const template = templates.find((t) => t.id === templateId);
    if (!template || template.enabled !== true) {
      throw new NotFoundException('La notificación no existe o está desactivada');
    }

    const to = template.toRecipients ?? [];
    const cc = template.ccRecipients ?? [];
    const bcc = template.bccRecipients ?? [];
    const [actor, allUsers, resolvedRecipients] = await Promise.all([
      this.users.findById(Number(user.id)),
      this.users.findAll(),
      resolveLookupRecipients([...to, ...cc, ...bcc], formData),
    ]);
    // Grupos por rol: usuarios activos de la base, no una lista del navegador.
    const users: EmailUserRef[] = allUsers.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      active: u.isActive,
    }));

    return this.email.sendEmail({
      subject: renderTemplate(template.subject ?? '', formData, { html: false }),
      emailBody: renderTemplate(template.emailBody ?? '', formData, { html: true }),
      senderName: template.senderName ?? '',
      replyTo: template.replyTo ?? '',
      toRecipients: to,
      ccRecipients: cc,
      bccRecipients: bcc,
      users,
      currentUserEmail: actor?.email ?? null,
      formData,
      attachments,
      resolvedRecipients,
    });
  }
}
