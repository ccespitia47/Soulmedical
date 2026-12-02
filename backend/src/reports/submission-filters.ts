// Filtros del reporte Excel: los mismos de la tabla de registros
// (records.service.listByForm) para que el Excel traiga exactamente los
// registros que la persona ve filtrados.

export type SubmissionFilters = { from?: string; to?: string; q?: string };

type SubmissionLike = { _id?: unknown; data?: unknown; submittedAt?: unknown };

const clean = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;

/** Normaliza el body (solo strings no vacíos; fechas `YYYY-MM-DD`). */
export function parseSubmissionFilters(body: unknown): SubmissionFilters {
  const b = (body ?? {}) as Record<string, unknown>;
  const date = (v: unknown) => {
    const s = clean(v);
    return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
  };
  return { from: date(b.from), to: date(b.to), q: clean(b.q) };
}

export function hasFilters(f: SubmissionFilters): boolean {
  return !!(f.from || f.to || f.q);
}

/**
 * ¿El envío pasa los filtros? Fechas inclusivas (`to` hasta el final del día,
 * en UTC como la tabla) y texto contenido en el ID o en cualquier valor.
 */
export function matchesSubmissionFilters(sub: SubmissionLike, f: SubmissionFilters): boolean {
  if (f.from || f.to) {
    const at = sub.submittedAt ? new Date(sub.submittedAt as string | Date).getTime() : NaN;
    if (Number.isNaN(at)) return false;
    if (f.from && at < new Date(f.from).getTime()) return false;
    if (f.to && at > new Date(`${f.to}T23:59:59.999Z`).getTime()) return false;
  }
  const needle = f.q?.toLowerCase();
  if (needle) {
    const id = String(sub._id ?? '').toLowerCase();
    if (id.includes(needle)) return true;
    const data = (sub.data ?? {}) as Record<string, unknown>;
    return Object.values(data).some((v) => String(v ?? '').toLowerCase().includes(needle));
  }
  return true;
}
