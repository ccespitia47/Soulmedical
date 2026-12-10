import { ActivityReportService, activityDisplay, activityText } from './activity-report.service';
import { buildReportColumns, reportRowCount } from '../reports/report-rows';

// Planeación / Cumplimiento en reportes: las llaves internas se ven como el
// texto de la actividad, una actividad por fila, y la Planeación trae Estado
// + Fecha de cumplimiento en la fila de cada actividad.
describe('ActivityReportService', () => {
  const plannedAt = new Date('2026-11-05T15:00:00Z');
  const planning = {
    _id: 'plan-1',
    submittedAt: plannedAt,
    data: {
      acts: JSON.stringify([
        { actividad: 'Visita cliente X', ciudad: 'Bogotá' },
        { actividad: 'Capacitación', ciudad: 'Cali' },
      ]),
    },
  };
  const pendingWidget = {
    id: 'pend',
    type: 'pending_activity',
    label: 'Actividades pendientes',
    config: { planningFormId: 'form-plan', subformWidgetId: 'acts', displayFields: ['actividad', 'ciudad'] },
  };
  const efectiva = { id: 'efe', type: 'radio', label: 'Efectiva' };
  const subformWidget = {
    id: 'acts',
    type: 'subform',
    label: 'Actividades',
    config: { fields: [{ id: 'actividad', label: 'Actividad' }] },
  };

  function build() {
    const submissionModel = {
      find: jest.fn((q: Record<string, unknown>) => ({
        select: () => ({
          lean: async () =>
            'completesActivities' in q
              ? [{ completesActivities: ['plan-1:0'], submittedAt: new Date('2026-11-20T15:00:00Z') }]
              : [planning],
        }),
      })),
    };
    const formModel = {
      find: jest.fn(() => ({
        lean: async () => [{ schema: { widgets: [pendingWidget] } }],
      })),
    };
    return new ActivityReportService(submissionModel as never, formModel as never);
  }

  it('texto como en el formulario; la tabla agrega la fecha de planeación', () => {
    expect(activityText({ index: 0, fields: { a: 'Visita', b: '' } }, ['a', 'b'])).toBe('Visita');
    expect(activityText({ index: 2, fields: {} }, [])).toBe('Actividad 3');
    expect(activityDisplay({ text: 'Visita', plannedAt })).toBe('Visita (planeada 5/11/2026)');
    expect(activityDisplay(undefined)).toBe('Actividad no encontrada');
  });

  it('Cumplimiento: una fila por actividad, con texto y fecha de planeación', async () => {
    const data = { efe: 'SI', pend: JSON.stringify(['plan-1:0', 'plan-1:1', 'otra:0']) };
    const ctx = await build().buildContext('form-cumpl', [efectiva, pendingWidget], [[{ _id: 'c1', data }]]);
    const cols = buildReportColumns([efectiva, pendingWidget], ctx);
    expect(cols.map((c) => c.header).slice(4)).toEqual([
      'Efectiva',
      'Actividades pendientes',
      'Actividades pendientes - Fecha planeación',
    ]);
    expect(reportRowCount([efectiva, pendingWidget], data)).toBe(3);
    const rows = [0, 1, 2].map((row) => cols.slice(4).map((c) => c.value({ id: 'c1', data, row })));
    expect(rows).toEqual([
      ['SI', 'Visita cliente X · Bogotá', '5/11/2026'],
      ['', 'Capacitación · Cali', '5/11/2026'],
      ['', 'Actividad no encontrada', ''],
    ]);
  });

  it('Planeación: Estado y Fecha cumplimiento en la fila de cada actividad', async () => {
    const ctx = await build().buildContext('form-plan', [subformWidget], [[planning]]);
    expect([...ctx.plannedSubforms]).toEqual(['acts']);
    const cols = buildReportColumns([subformWidget], ctx);
    expect(cols.map((c) => c.header).slice(4)).toEqual([
      'Actividades - Actividad',
      'Actividades - Estado',
      'Actividades - Fecha cumplimiento',
    ]);
    const rows = [0, 1].map((row) =>
      cols.slice(4).map((c) => c.value({ id: 'plan-1', data: planning.data, row })),
    );
    expect(rows).toEqual([
      ['Visita cliente X', 'Completada', '20/11/2026'],
      ['Capacitación', 'Pendiente', ''],
    ]);
  });
});
