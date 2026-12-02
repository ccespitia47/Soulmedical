import {
  hasFilters,
  matchesSubmissionFilters,
  parseSubmissionFilters,
} from './submission-filters';

// El Excel por correo usa los mismos filtros que la tabla de registros.
describe('Filtros del reporte Excel', () => {
  const sub = {
    _id: '7eff9beb1234',
    submittedAt: new Date('2026-11-24T17:17:03Z'),
    data: { texto: 'Prueba', busqueda: 'COLMENA' },
  };

  it('normaliza el body e ignora valores vacíos o fechas inválidas', () => {
    expect(parseSubmissionFilters({ from: '2026-11-01', to: '', q: '  colmena ' })).toEqual({
      from: '2026-11-01',
      to: undefined,
      q: 'colmena',
    });
    expect(parseSubmissionFilters({ from: 'ayer' }).from).toBeUndefined();
    expect(hasFilters(parseSubmissionFilters(undefined))).toBe(false);
  });

  it('rango de fechas inclusivo (el "hasta" cubre todo el día)', () => {
    expect(matchesSubmissionFilters(sub, { from: '2026-11-24', to: '2026-11-24' })).toBe(true);
    expect(matchesSubmissionFilters(sub, { from: '2026-11-25' })).toBe(false);
    expect(matchesSubmissionFilters(sub, { to: '2026-11-23' })).toBe(false);
  });

  it('texto en cualquier valor (sin mayúsculas) o en el ID', () => {
    expect(matchesSubmissionFilters(sub, { q: 'colm' })).toBe(true);
    expect(matchesSubmissionFilters(sub, { q: '7eff9b' })).toBe(true);
    expect(matchesSubmissionFilters(sub, { q: 'otro' })).toBe(false);
  });
});
