/** Utilidades para leer Google Sheets públicos (CSV) desde el backend. */

export function parseSheetsUrl(
  url: string,
): { id: string; gid: string | null; published: boolean } | null {
  const publishedMatch = url.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9-_]+)/);
  if (publishedMatch) {
    const gidMatch = url.match(/[?#&]gid=(\d+)/);
    return { id: publishedMatch[1], gid: gidMatch?.[1] ?? null, published: true };
  }
  const idMatch = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) return null;
  const gidMatch = url.match(/[?#&]gid=(\d+)/);
  return { id: idMatch[1], gid: gidMatch?.[1] ?? null, published: false };
}

/** Parser CSV que respeta comillas (comas/saltos embebidos y "" escapadas). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (c === '\r') {
        /* skip */
      } else field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Descarga TODAS las filas (objetos keyed por header) de un Sheet público.
 * La URL final siempre es docs.google.com (se arma con el id parseado), así
 * que un valor guardado no puede apuntar el fetch a otro host.
 */
export async function fetchSheetRows(url: string): Promise<Record<string, string>[]> {
  const parsed = parseSheetsUrl(url);
  if (!parsed) throw new Error('URL de Google Sheets no reconocida');
  const params = new URLSearchParams(parsed.published ? { output: 'csv' } : { format: 'csv' });
  if (parsed.gid) params.set('gid', parsed.gid);
  const csvUrl = parsed.published
    ? `https://docs.google.com/spreadsheets/d/e/${parsed.id}/pub?${params.toString()}`
    : `https://docs.google.com/spreadsheets/d/${parsed.id}/export?${params.toString()}`;
  const res = await fetch(csvUrl, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (/^\s*<!doctype html/i.test(text)) throw new Error('el Sheet no es público');
  const rows = parseCsv(text).map((r) => r.map((c) => c.trim()));
  const headers = rows[0] ?? [];
  return rows
    .slice(1)
    .filter((r) => r.some((c) => c !== ''))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
}
