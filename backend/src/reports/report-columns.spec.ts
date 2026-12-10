import {
  formatSubformCell,
  parseSubformEntries,
  selectReportFields,
  type ReportWidget,
} from './report-columns';
import { buildReportColumns, reportRowCount, type ReportRowInput } from './report-rows';

describe('formatSubformCell', () => {
  it('aplana un arreglo JSON de checkbox a texto', () => {
    expect(formatSubformCell('["Opción 1"]')).toBe('Opción 1');
    expect(formatSubformCell('["Opción 1","Opción 2"]')).toBe('Opción 1, Opción 2');
  });

  it('devuelve strings planos tal cual', () => {
    expect(formatSubformCell('1015437174')).toBe('1015437174');
    expect(formatSubformCell('2026-07-29')).toBe('2026-07-29');
  });

  it('maneja vacíos', () => {
    expect(formatSubformCell(null)).toBe('');
    expect(formatSubformCell(undefined)).toBe('');
    expect(formatSubformCell('')).toBe('');
  });
});

describe('parseSubformEntries', () => {
  const raw =
    '[{"ig34gwuf":"1111111111","zwded3gd":"2026-07-29","zj4tg2wh":"[\\"Opción 1\\"]"}]';

  it('parsea el string JSON a entradas y tolera valores inválidos', () => {
    const entries = parseSubformEntries(raw);
    expect(entries).toHaveLength(1);
    expect(entries[0].ig34gwuf).toBe('1111111111');
    expect(parseSubformEntries('')).toEqual([]);
    expect(parseSubformEntries('no-json')).toEqual([]);
    expect(parseSubformEntries(null)).toEqual([]);
  });
});

describe('Excel: una fila por entrada del subformulario', () => {
  const text: ReportWidget = { id: 'w_text', label: 'Texto', type: 'text' };
  const sub: ReportWidget = {
    id: 'sub_bio',
    label: 'Subformulario',
    type: 'subform',
    config: {
      fields: [
        { id: 'tel', label: 'Teléfono', type: 'phone' },
        { id: 'ops', label: 'Opciones', type: 'checkbox' },
      ],
    },
  };
  const data = {
    w_text: 'Prueba',
    sub_bio: JSON.stringify([
      { tel: '111', ops: '["A","B"]' },
      { tel: '222', ops: '["C"]' },
    ]),
  };
  const base: Omit<ReportRowInput, 'row'> = {
    id: 'abc123',
    serialNumber: 7,
    data,
    submittedAt: new Date('2026-11-24T17:17:03Z'),
    userName: 'Ana',
  };

  it('columnas: N° Registro, ID, Fecha, Usuario y luego el formulario (sin #1, #2)', () => {
    expect(buildReportColumns([text, sub]).map((c) => c.header)).toEqual([
      'N° Registro',
      'ID',
      'Fecha',
      'Usuario',
      'Texto',
      'Subformulario - Teléfono',
      'Subformulario - Opciones',
    ]);
  });

  it('cada entrada en su fila; N°/ID/Fecha/Usuario se repiten y lo general solo va en la primera', () => {
    const cols = buildReportColumns([text, sub]);
    expect(reportRowCount([text, sub], data)).toBe(2);
    const row = (i: number) => cols.map((c) => c.value({ ...base, row: i }));
    const [r0, r1] = [row(0), row(1)];
    expect(r0[0]).toBe('7');
    expect(r0[1]).toBe('abc123');
    expect(r0[3]).toBe('Ana');
    expect(r0.slice(4)).toEqual(['Prueba', '111', 'A, B']);
    expect(r1[0]).toBe('7');
    expect(r1[1]).toBe('abc123');
    expect(r1[2]).toBe(r0[2]);
    expect(r1.slice(4)).toEqual(['', '222', 'C']);
  });

  it('registro viejo sin número: la celda N° Registro queda vacía', () => {
    const cols = buildReportColumns([text]);
    expect(cols[0].value({ ...base, serialNumber: null, row: 0 })).toBe('');
  });

  it('un envío sin entradas ocupa una fila; subformulario sin campos va como una columna', () => {
    expect(reportRowCount([text, sub], { w_text: 'x' })).toBe(1);
    const empty: ReportWidget = { id: 's2', label: 'Vacío', type: 'subform', config: { fields: [] } };
    expect(buildReportColumns([empty]).map((c) => c.header)).toEqual(['N° Registro', 'ID', 'Fecha', 'Usuario', 'Vacío']);
  });
});

describe('selectReportFields (campos sueltos de un subformulario)', () => {
  const text: ReportWidget = { id: 'w_text', label: 'Texto', type: 'text' };
  const sub: ReportWidget = {
    id: 'sub_bio',
    label: 'Subformulario',
    type: 'subform',
    config: {
      fields: [
        { id: 'a', label: 'Teléfono', type: 'phone' },
        { id: 'b', label: 'Fecha', type: 'date' },
      ],
    },
  };
  const headers = (ws: ReportWidget[]) => buildReportColumns(ws).map((c) => c.header).slice(4);

  it('exporta solo los campos internos elegidos, en el orden del formulario', () => {
    const out = selectReportFields([text, sub], ['sub_bio::b', 'w_text']);
    expect(out.map((w) => w.id)).toEqual(['w_text', 'sub_bio']);
    expect(headers(out)).toEqual(['Texto', 'Subformulario - Fecha']);
  });

  it('el id del subformulario solo sigue exportando todos sus campos', () => {
    expect(headers(selectReportFields([sub], ['sub_bio']))).toEqual([
      'Subformulario - Teléfono',
      'Subformulario - Fecha',
    ]);
  });

  it('sin selección: nada, o todo con allIfEmpty', () => {
    expect(selectReportFields([text, sub], [])).toEqual([]);
    expect(selectReportFields([text, sub], [], true)).toHaveLength(2);
  });
});

describe('selectReportFields: sin encabezados ni bloques HTML', () => {
  it('omite header/html_block/image/video aunque vengan pedidos, también dentro de subformularios', () => {
    const ws: ReportWidget[] = [
      { id: 'h', label: 'Encabezado', type: 'header' },
      { id: 'b', label: 'Bloque HTML', type: 'html_block' },
      { id: 't', label: 'Texto', type: 'text' },
      {
        id: 's',
        label: 'Sub',
        type: 'subform',
        config: { fields: [{ id: 'x', label: 'Título', type: 'htmlblock' }, { id: 'y', label: 'Dato', type: 'text' }] },
      },
    ];
    const out = selectReportFields(ws, [], true);
    expect(out.map((w) => w.id)).toEqual(['t', 's']);
    expect(buildReportColumns(out).map((c) => c.header).slice(4)).toEqual(['Texto', 'Sub - Dato']);
    expect(selectReportFields(ws, ['h', 'b']).length).toBe(0);
  });
});
