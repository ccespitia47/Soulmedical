import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { renderTemplate, validatePdfAttachments } from './template-render';
import { resolveLookupRecipients } from './lookup-recipients';
import { EmailModule } from './email.module';
import { FormNotifyService } from '../forms/form-notify.service';
import { ConsentNotifyService, CLINIC_EMAIL } from '../consents/consent-notify.service';
import { EstadoConsentimiento, TipoConsentimiento } from '../consents/consent-record.schema';
import { UserRole } from '../users/user.entity';

const PDF = Buffer.from('%PDF-1.4 contenido').toString('base64');
const pdf = (name = 'reporte.pdf') => ({ name, contentType: 'application/pdf', contentBytes: PDF });

describe('2c · render y adjuntos', () => {
  it('escapa los valores en el HTML, no en el asunto', () => {
    const data = { nombre: '<a href="x">Ana</a>' };
    expect(renderTemplate('Hola ${nombre}', data, { html: true })).toBe(
      'Hola &lt;a href=&quot;x&quot;&gt;Ana&lt;/a&gt;',
    );
    expect(renderTemplate('Hola ${nombre}', data, { html: false })).toBe('Hola <a href="x">Ana</a>');
    expect(renderTemplate('${falta}', {}, { html: true })).toBe('');
  });

  it('solo acepta PDF reales, con nombre saneado y límite de cantidad', () => {
    expect(validatePdfAttachments([pdf('../a/b:c.pdf')])[0].name).toBe('.._a_b_c.pdf');
    const html = Buffer.from('<html>').toString('base64');
    expect(() => validatePdfAttachments([{ name: 'x.pdf', contentBytes: html }])).toThrow(
      BadRequestException,
    );
    expect(() => validatePdfAttachments(Array(6).fill(pdf()))).toThrow(BadRequestException);
    expect(validatePdfAttachments(undefined)).toEqual([]);
  });
});

describe('2c · destinatarios lookup en el servidor', () => {
  it('busca la fila sin tildes ni mayúsculas y toma la columna de correo', async () => {
    const fetchRows = jest.fn(async () => [
      { Ciudad: 'Bogotá', Correo: 'bog@x.com' },
      { Ciudad: 'Cali', Correo: 'cali@x.com' },
    ]);
    const recipients = [
      { type: 'lookup' as const, id: 'r1', widgetId: 'w', sheetUrl: 'u', matchColumn: 'Ciudad', emailColumn: 'Correo' },
      { type: 'static' as const, id: 'r2', email: 'a@x.com' },
    ];
    expect(await resolveLookupRecipients(recipients, { w: 'BOGOTA' }, fetchRows)).toEqual({
      r1: 'bog@x.com',
    });
    expect(await resolveLookupRecipients(recipients, { w: 'Medellín' }, fetchRows)).toEqual({});
  });
});

describe('2c · POST /email/send eliminado', () => {
  it('EmailModule ya no expone controladores', () => {
    expect(Reflect.getMetadata('controllers', EmailModule) ?? []).toEqual([]);
  });
});

describe('2c · FormNotifyService', () => {
  const template = {
    id: 'tpl-0',
    enabled: true,
    subject: 'Nuevo: ${nombre}',
    emailBody: '<p>${nombre}</p>',
    toRecipients: [{ type: 'group', id: 'g', group: 'coordinator' }],
  };
  function build(opts: { access?: boolean; templates?: unknown[]; submission?: Record<string, unknown> | null } = {}) {
    const forms = {
      assertFormAccess: jest.fn(async () => {
        if (opts.access === false) throw new ForbiddenException();
      }),
      findOne: jest.fn(async () => ({ emailTemplates: opts.templates ?? [template] })),
    };
    const users = {
      findById: jest.fn(async () => ({ id: 7, email: 'yo@x.com' })),
      findAll: jest.fn(async () => [
        { id: 1, email: 'c@x.com', name: 'C', role: UserRole.COORDINATOR, isActive: true },
      ]),
    };
    const email = { sendEmail: jest.fn(async () => ({ success: true, message: 'ok', recipients: 1 })) };
    // Imita connection.collection('form_submissions').findOne(filtro).
    const findOne = jest.fn(async (filter: Record<string, unknown>) => {
      const s = opts.submission;
      if (!s) return null;
      return Object.entries(filter).every(([k, v]) => s[k] === v) ? s : null;
    });
    const connection = { collection: jest.fn(() => ({ findOne })) };
    const svc = new FormNotifyService(forms as never, users as never, email as never, connection as never);
    return { svc, forms, email };
  }
  const user = { id: 7, role: 'user' };

  it('arma el correo con la plantilla GUARDADA, escapando valores y usuarios de la base', async () => {
    const { svc, email } = build();
    await svc.notify('f1', { templateId: 'tpl-0', formData: { nombre: '<b>Ana</b>' }, attachments: [pdf()] }, user);
    const sent = (email.sendEmail.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(sent.subject).toBe('Nuevo: <b>Ana</b>');
    expect(sent.emailBody).toBe('<p>&lt;b&gt;Ana&lt;/b&gt;</p>');
    expect(sent.toRecipients).toEqual(template.toRecipients);
    expect(sent.currentUserEmail).toBe('yo@x.com');
    expect(sent.users).toEqual([{ id: 1, email: 'c@x.com', name: 'C', role: 'coordinator', active: true }]);
  });

  it('ignora destinatarios/asunto que mande el navegador', async () => {
    const { svc, email } = build();
    const body = { templateId: 'tpl-0', formData: {}, subject: 'x', toRecipients: [{ type: 'static', email: 'evil@x.com' }] };
    await svc.notify('f1', body as never, user);
    const sent = (email.sendEmail.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(JSON.stringify(sent)).not.toContain('evil@x.com');
  });

  it('${serialNumber} sale del registro guardado del propio usuario, nunca del navegador', async () => {
    const tpl = { ...template, subject: 'Registro N° ${serialNumber}', emailBody: '<p>${serialNumber}</p>' };
    const sub = { _id: 's1', formId: 'f1', submittedById: 7, serialNumber: 42 };
    const { svc, email } = build({ templates: [tpl], submission: sub });
    await svc.notify('f1', { templateId: 'tpl-0', formData: { serialNumber: '999' }, submissionId: 's1' }, user);
    const sent = (email.sendEmail.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(sent.subject).toBe('Registro N° 42');
    expect(sent.emailBody).toBe('<p>42</p>');
  });

  it('${serialNumber} queda vacío si el registro es de otro usuario o no llega submissionId', async () => {
    const tpl = { ...template, subject: 'N° ${serialNumber}' };
    const ajeno = { _id: 's1', formId: 'f1', submittedById: 99, serialNumber: 42 };
    const a = build({ templates: [tpl], submission: ajeno });
    await a.svc.notify('f1', { templateId: 'tpl-0', formData: { serialNumber: '999' }, submissionId: 's1' }, user);
    expect(((a.email.sendEmail.mock.calls[0] as unknown[])[0] as Record<string, unknown>).subject).toBe('N° ');
    const b = build({ templates: [tpl] });
    await b.svc.notify('f1', { templateId: 'tpl-0', formData: { serialNumber: '999' } }, user);
    expect(((b.email.sendEmail.mock.calls[0] as unknown[])[0] as Record<string, unknown>).subject).toBe('N° ');
  });

  it('sin acceso al formulario → 403; plantilla inexistente o desactivada → 404', async () => {
    await expect(build({ access: false }).svc.notify('f1', { templateId: 'tpl-0', formData: {} }, user)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(build().svc.notify('f1', { templateId: 'otra', formData: {} }, user)).rejects.toBeInstanceOf(NotFoundException);
    const off = build({ templates: [{ ...template, enabled: false }] });
    await expect(off.svc.notify('f1', { templateId: 'tpl-0', formData: {} }, user)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('2c · ConsentNotifyService', () => {
  const base = {
    tipo: TipoConsentimiento.VACUNACION,
    entidad: 'SOUL',
    nombres: 'Ana <b>',
    apellidos: 'Pérez',
    numDoc: '123',
    estado: EstadoConsentimiento.FIRMADO,
    respuestas: { correo: 'ana@x.com', otro: 5 },
    createdById: 7,
    createdAt: new Date(),
  };
  function build(rec: Record<string, unknown> | null) {
    const model = { findById: jest.fn(() => ({ lean: async () => rec })) };
    const email = { sendEmail: jest.fn(async () => ({ success: true, message: 'ok', recipients: 2 })) };
    const users = { findById: jest.fn(async () => ({ id: 7, email: 'yo@x.com' })) };
    return { svc: new ConsentNotifyService(model as never, email as never, users as never), email };
  }

  it('envía a la clínica y al paciente con el texto del servidor y el PDF', async () => {
    const { svc, email } = build(base);
    await svc.notify('c1', pdf(), 7);
    type Sent = {
      subject: string;
      emailBody: string;
      toRecipients: unknown[];
      formData: unknown;
      attachments: { name: string }[];
    };
    const sent = (email.sendEmail.mock.calls[0] as unknown[])[0] as Sent;
    expect(sent.subject).toBe('Consentimiento Consentimiento Informado para Vacunación SOUL firmado - Ana <b> Pérez');
    expect(sent.emailBody).toContain('Ana &lt;b&gt; Pérez');
    expect(sent.emailBody).toContain('SOULMEDICAL LTDA');
    expect(sent.toRecipients[0]).toEqual({ id: 'clinic', type: 'static', email: CLINIC_EMAIL });
    expect(sent.formData).toEqual({ correo: 'ana@x.com' });
    expect(sent.attachments[0].name).toBe('consentimiento-vacunacion.pdf');
  });

  it('solo quien lo registró, dentro de 1 hora y si no está anulado', async () => {
    await expect(build(base).svc.notify('c1', pdf(), 8)).rejects.toBeInstanceOf(ForbiddenException);
    const viejo = { ...base, createdAt: new Date(Date.now() - 2 * 60 * 60_000) };
    await expect(build(viejo).svc.notify('c1', pdf(), 7)).rejects.toBeInstanceOf(ForbiddenException);
    const anulado = { ...base, estado: EstadoConsentimiento.ANULADO };
    await expect(build(anulado).svc.notify('c1', pdf(), 7)).rejects.toBeInstanceOf(BadRequestException);
    await expect(build(null).svc.notify('c1', pdf(), 7)).rejects.toBeInstanceOf(NotFoundException);
    await expect(build(base).svc.notify('c1', undefined, 7)).rejects.toBeInstanceOf(BadRequestException);
  });
});
