import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ConsentRecord,
  ConsentRecordDocument,
  EstadoConsentimiento,
  TipoConsentimiento,
} from './consent-record.schema';
import { EmailService } from '../email/email.service';
import { UsersService } from '../users/users.service';
import type { SendEmailResult } from '../email/email.types';
import { escapeHtml, validatePdfAttachments } from '../email/template-render';

/** Buzón de la clínica que recibe copia de todo consentimiento firmado. */
export const CLINIC_EMAIL = 'consentimientos@gruposoul.com';
/** Ventana para enviar (o reintentar) el correo tras crear el registro. */
export const NOTIFY_WINDOW_MS = 60 * 60_000;

const ENTIDAD_NOMBRE: Record<string, string> = {
  SOUL: 'SOULMEDICAL LTDA',
  SAI: 'SERVICIOS Y ASESORÍAS EN INFECTOLOGÍA SAI',
};

// Mismo texto que las definiciones del frontend (src/components/consents/definitions).
const TITULOS: Record<TipoConsentimiento, string> = {
  [TipoConsentimiento.VACUNACION]: 'Consentimiento Informado para Vacunación',
  [TipoConsentimiento.VACUNACION_B]: 'Consentimiento Informado para Vacunación',
  [TipoConsentimiento.TUBERCULINA]:
    'Consentimiento Informado para Aplicación de Prueba de Tuberculina (Técnica de Mantoux)',
  [TipoConsentimiento.VENOPUNCION]: 'Consentimiento Informado para Venopunción',
  [TipoConsentimiento.VIH]: 'Consentimiento Informado para la Prueba de VIH',
  [TipoConsentimiento.INFECTOLOGIA]:
    'Consentimiento Informado - Consulta Externa de Infectología',
};

/** Solo Vacunación es multi-entidad; el resto de consentimientos son de SAI. */
export function consentMeta(tipo: TipoConsentimiento, entidad: string | null) {
  const display = entidad === 'SOUL' || entidad === 'SAI' ? entidad : 'SAI';
  return { titulo: TITULOS[tipo], displayName: display, entidadNombre: ENTIDAD_NOMBRE[display] };
}

/**
 * Correo de "consentimiento firmado" (clínica + paciente) con el PDF que
 * genera el navegador. Reemplaza al envío por POST /email/send: el texto y los
 * destinatarios salen del registro guardado, no del navegador.
 */
@Injectable()
export class ConsentNotifyService {
  constructor(
    @InjectModel(ConsentRecord.name) private readonly model: Model<ConsentRecordDocument>,
    private readonly email: EmailService,
    private readonly users: UsersService,
  ) {}

  async notify(id: string, attachment: unknown, userId: number): Promise<SendEmailResult> {
    const [pdf] = validatePdfAttachments(attachment ? [attachment] : []);
    if (!pdf) throw new BadRequestException('Falta el PDF del consentimiento');

    const rec = await this.model.findById(id).lean();
    if (!rec) throw new NotFoundException(`Consentimiento ${id} no encontrado`);
    if (rec.createdById !== userId) {
      throw new ForbiddenException('Solo quien registró el consentimiento puede enviarlo');
    }
    if (rec.estado === EstadoConsentimiento.ANULADO) {
      throw new BadRequestException('El consentimiento está anulado');
    }
    if (Date.now() - new Date(rec.createdAt).getTime() > NOTIFY_WINDOW_MS) {
      throw new ForbiddenException('El plazo para enviar este consentimiento por correo venció');
    }

    const m = consentMeta(rec.tipo, rec.entidad);
    const paciente = `${rec.nombres ?? ''} ${rec.apellidos ?? ''}`.trim();
    const formData: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec.respuestas ?? {})) {
      if (typeof v === 'string') formData[k] = v;
    }
    const actor = await this.users.findById(userId);

    return this.email.sendEmail({
      subject: `Consentimiento ${m.titulo} ${m.displayName} firmado - ${paciente}`,
      senderName: `${m.displayName} - Consentimientos`,
      emailBody: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#374151;">
        <h2 style="color:#0f766e;margin:0 0 12px;">Consentimiento ${escapeHtml(m.titulo)} · ${m.displayName}</h2>
        <p>Se ha registrado y firmado el consentimiento de
        <strong>${escapeHtml(paciente)}</strong> (documento ${escapeHtml(rec.numDoc ?? '')}).</p>
        <p>Adjuntamos el consentimiento firmado en formato PDF.</p>
        <p style="color:#9ca3af;font-size:12px;">${escapeHtml(m.entidadNombre)}</p>
      </div>`,
      // 'current_user': primer correo de las respuestas (el del paciente); si no
      // hay, quien registró. Igual que el envío anterior desde el navegador.
      toRecipients: [
        { id: 'clinic', type: 'static', email: CLINIC_EMAIL },
        { id: 'patient', type: 'group', group: 'current_user', groupLabel: 'Paciente' },
      ],
      currentUserEmail: actor?.email ?? null,
      formData,
      attachments: [{ ...pdf, name: `consentimiento-${rec.tipo}.pdf` }],
    });
  }
}
