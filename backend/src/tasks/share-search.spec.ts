import { TasksService } from './tasks.service';
import { shareSearchAllowedKeys } from './share-search';

// Búsqueda del enlace compartido (público): sin texto no hay lista y solo
// salen las columnas que el widget usa (nunca el envío completo).
describe('TasksService.searchFromShare', () => {
  const widget = {
    id: 'w-search',
    type: 'search',
    config: {
      sourceType: 'form_submissions',
      sourceFormId: 'form-src',
      searchableFields: ['doc'],
      displayColumns: [{ key: 'nombre', label: 'Nombre' }],
      fieldMappings: [{ sourceField: 'ciudad', targetWidgetId: 'w-ciudad' }],
    },
  };
  const task = {
    formId: 'form-task',
    widgets: [widget],
    emailTemplates: [
      { recipients: [{ type: 'field', widgetId: 'w-search', column: 'correo' }] },
    ],
  };
  const fullRow = {
    doc: '123456',
    nombre: 'Ana',
    ciudad: 'Cali',
    correo: 'ana@x.com',
    firma: 'data:image/png;base64,AAAA',
    diagnostico: 'privado',
  };

  function build() {
    const taskModel = {
      findOne: jest.fn(() => ({ lean: () => Promise.resolve(task) })),
    };
    const submissionsService = {
      searchSubmissions: jest.fn(async () => ({ results: [fullRow] })),
    };
    const formsService = {
      findOne: jest.fn(async () => ({ isActive: true, isPublic: true })),
    };
    const service = new TasksService(
      taskModel as never,
      {} as never,
      submissionsService as never,
      formsService as never,
      {} as never,
    );
    return { service, submissionsService };
  }

  it('sin texto o con menos de 3 caracteres devuelve [] sin consultar', async () => {
    const { service, submissionsService } = build();
    expect(await service.searchFromShare('tok', 'w-search', '')).toEqual({ results: [] });
    expect(await service.searchFromShare('tok', 'w-search', ' ab ')).toEqual({ results: [] });
    expect(submissionsService.searchSubmissions).not.toHaveBeenCalled();
  });

  it('devuelve solo las columnas que usa el widget', async () => {
    const { service, submissionsService } = build();
    const res = await service.searchFromShare('tok', 'w-search', '123');
    expect(res.results).toEqual([
      { doc: '123456', nombre: 'Ana', ciudad: 'Cali', correo: 'ana@x.com' },
    ]);
    expect(submissionsService.searchSubmissions).toHaveBeenCalledWith(
      'form-src',
      '123',
      ['doc'],
      20,
    );
  });

  it('ignora destinatarios de otros widgets', () => {
    const keys = shareSearchAllowedKeys('w-otro', widget.config, task.emailTemplates);
    expect(keys.has('correo')).toBe(false);
  });
});
