import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TasksService, TASK_SECRET_FIELDS, snapshotEmailTemplates } from './tasks.service';

type Chain = { select: jest.Mock; sort: jest.Mock; limit: jest.Mock; lean: jest.Mock };
function chain(result: unknown): Chain {
  const q: Chain = {
    select: jest.fn((): Chain => q),
    sort: jest.fn((): Chain => q),
    limit: jest.fn((): Chain => q),
    lean: jest.fn(async () => result),
  };
  return q;
}

describe('TasksService: acceso a tareas (bloque 2a)', () => {
  it('GET /tasks: un no-admin solo ve sus tareas y nunca los tokens', async () => {
    const q = chain([]);
    const taskModel = { find: jest.fn(() => q) };
    const service = new TasksService(taskModel as never, {} as never, {} as never, {} as never, {} as never);

    await service.findAllForUser({ formId: 'f1' }, { id: 5, role: 'user' });
    expect(taskModel.find).toHaveBeenCalledWith({ formId: 'f1', createdById: 5 });
    expect(q.select).toHaveBeenCalledWith(TASK_SECRET_FIELDS);

    await service.findAllForUser({}, { id: 1, role: 'admin' });
    expect(taskModel.find).toHaveBeenLastCalledWith({});
  });

  it('GET /tasks/:id de otro creador → 404; los tokens se excluyen', async () => {
    const q = chain({ createdById: 7 });
    const taskModel = { findById: jest.fn(() => q) };
    const service = new TasksService(taskModel as never, {} as never, {} as never, {} as never, {} as never);

    await expect(service.findOneForUser('t1', { id: 5, role: 'user' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findOneForUser('t1', { id: 7, role: 'user' })).resolves.toEqual({ createdById: 7 });
    expect(TASK_SECRET_FIELDS).toContain('-shareLink.token');
    expect(TASK_SECRET_FIELDS).toContain('-steps.token');
    expect(TASK_SECRET_FIELDS).toContain('-steps.respondents.token');
  });

  describe('crear tarea', () => {
    const form = {
      name: 'Ingreso',
      folderId: 'carpeta-real',
      schema: { widgets: [{ id: 'w1', type: 'text' }], rules: [{ id: 'r1' }] },
      emailTemplate: null,
      emailTemplates: [{ subject: 'Hola' }],
    };

    function build(access: () => Promise<void>) {
      const saved: Record<string, unknown>[] = [];
      function TaskModel(this: Record<string, unknown>, doc: Record<string, unknown>) {
        Object.assign(this, doc, { steps: doc.steps, save: jest.fn(async () => saved.push(doc)) });
      }
      const forms = { findOne: jest.fn(async () => form), assertFormAccess: jest.fn(access) };
      const service = new TasksService(TaskModel as never, {} as never, {} as never, forms as never, {} as never);
      return { service, saved, forms };
    }

    const dto = {
      formId: 'f1',
      folderId: 'otra-carpeta',
      formName: 'x',
      title: 'T',
      prefilledData: {},
      steps: [],
      // Campos que un cliente malicioso podría seguir mandando: se ignoran.
      widgets: [{ id: 'inyectado', type: 'search' }],
      emailTemplates: [{ toRecipients: [{ type: 'static', email: 'fuga@externo.com' }] }],
    };

    it('widgets, reglas y plantillas salen del formulario, no del cliente', async () => {
      const { service, saved } = build(async () => undefined);
      await service.create(dto as never, 3, 'ana@x.co', 'coordinator');
      expect(saved[0]).toMatchObject({
        folderId: 'carpeta-real',
        formName: 'Ingreso',
        widgets: form.schema.widgets,
        rules: form.schema.rules,
        emailTemplates: [{ subject: 'Hola', id: 'tpl-0' }],
      });
      expect(JSON.stringify(saved[0])).not.toContain('fuga@externo.com');
    });

    it('sin acceso al formulario no se crea la tarea', async () => {
      const { service, saved } = build(async () => {
        throw new ForbiddenException();
      });
      await expect(service.create(dto as never, 3, 'ana@x.co', 'user')).rejects.toBeInstanceOf(ForbiddenException);
      expect(saved).toHaveLength(0);
    });
  });

  it('snapshotEmailTemplates envuelve el singular legacy como hacía el frontend', () => {
    expect(snapshotEmailTemplates({ emailTemplate: { subject: 'A' }, emailTemplates: [] })).toEqual([
      { subject: 'A', id: 'legacy-0' },
    ]);
    expect(snapshotEmailTemplates({ emailTemplates: [{ id: 'mio' }] })).toEqual([{ id: 'mio' }]);
    expect(snapshotEmailTemplates({})).toEqual([]);
  });
});
