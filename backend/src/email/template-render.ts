import { BadRequestException } from '@nestjs/common';
import type { EmailAttachment } from './email.types';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Reemplaza `${clave}` por su valor. En el cuerpo HTML (`html: true`) los
 * valores se escapan: los escribe quien llena el formulario y no deben poder
 * inyectar HTML (enlaces, formularios falsos) en un correo que sale del buzón
 * corporativo. El asunto es texto plano y no se escapa.
 */
export function renderTemplate(
  text: string,
  data: Record<string, string>,
  opts: { html: boolean },
): string {
  return text.replace(/\$\{([^}]+)\}/g, (_, key: string) => {
    const value = data[key] ?? '';
    return opts.html ? escapeHtml(value) : value;
  });
}

const MAX_ATTACHMENTS = 5;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Los PDF se siguen generando en el navegador; aquí solo se acepta eso: PDF
 * reales (cabecera %PDF), máx. 5 y 20 MB en total, con nombre saneado.
 */
export function validatePdfAttachments(input: unknown): EmailAttachment[] {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > MAX_ATTACHMENTS) {
    throw new BadRequestException(`Máximo ${MAX_ATTACHMENTS} adjuntos`);
  }
  let total = 0;
  return input.map((raw) => {
    const a = (raw ?? {}) as Partial<EmailAttachment>;
    const bytes = typeof a.contentBytes === 'string' ? a.contentBytes : '';
    if (!bytes || !BASE64_RE.test(bytes)) throw new BadRequestException('Adjunto inválido');
    const buf = Buffer.from(bytes, 'base64');
    total += buf.length;
    if (total > MAX_TOTAL_BYTES) throw new BadRequestException('Los adjuntos superan 20 MB');
    if (buf.subarray(0, 4).toString('latin1') !== '%PDF') {
      throw new BadRequestException('Solo se permiten adjuntos PDF');
    }
    const base = String(a.name ?? 'formulario')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .replace(/\.pdf$/i, '')
      .slice(0, 150) || 'formulario';
    return { name: `${base}.pdf`, contentType: 'application/pdf', contentBytes: bytes };
  });
}
