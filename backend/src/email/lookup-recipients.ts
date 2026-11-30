import { Logger } from '@nestjs/common';
import type { EmailRecipient } from './email.types';
import { fetchSheetRows } from '../utils/google-sheets';
import { foldText } from '../utils/accent-insensitive';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const logger = new Logger('LookupRecipients');

type Lookup = Extract<EmailRecipient, { type: 'lookup' }>;

/**
 * Resuelve en el servidor los destinatarios tipo "lookup": busca en el Sheet
 * de la plantilla guardada la fila cuyo `matchColumn` coincide (sin tildes ni
 * mayúsculas) con el valor del widget, y toma `emailColumn`. Devuelve
 * `{recipient.id: email}` para EmailService. Antes lo hacía el navegador.
 */
export async function resolveLookupRecipients(
  recipients: EmailRecipient[],
  formData: Record<string, string>,
  fetchRows: (url: string) => Promise<Record<string, string>[]> = fetchSheetRows,
): Promise<Record<string, string>> {
  const lookups = recipients.filter((r): r is Lookup => r.type === 'lookup');
  const cache = new Map<string, Record<string, string>[]>();
  const result: Record<string, string> = {};

  for (const r of lookups) {
    const { id, sheetUrl, matchColumn, emailColumn, widgetId } = r;
    if (!id || !sheetUrl || !matchColumn || !emailColumn || !widgetId) continue;
    const matchValue = String(formData[widgetId] ?? '').trim();
    if (!matchValue) continue;

    let rows = cache.get(sheetUrl);
    if (!rows) {
      try {
        rows = await fetchRows(sheetUrl);
        cache.set(sheetUrl, rows);
      } catch (e) {
        logger.warn(`No se pudo leer el Sheet del destinatario ${id}: ${(e as Error).message}`);
        continue;
      }
    }
    const needle = foldText(matchValue.trim());
    const found = rows.find((row) => foldText((row[matchColumn] ?? '').trim()) === needle);
    const email = (found?.[emailColumn] ?? '').trim();
    if (email && EMAIL_REGEX.test(email)) result[id] = email;
  }
  return result;
}
