import { ForbiddenException } from '@nestjs/common';
import { ExcelAccessService, containsString } from './excel-access.service';
import { AuthService } from '../auth/auth.service';
import { UserRole } from '../users/user.entity';

const URL = 'https://empresa.sharepoint.com/:x:/g/datos.xlsx';

type Actor = { id: number; role: UserRole; email: string; permissions?: string[] };

function build(opts: {
  actor: Actor;
  forms?: { _id: string; schema: unknown }[];
  tasks?: { widgets: unknown }[];
  accessible?: string[];
}) {
  const lean = (rows: unknown[]) => ({ lean: jest.fn(async () => rows) });
  const formModel = { find: jest.fn(() => lean(opts.forms ?? [])) };
  const taskModel = { find: jest.fn(() => lean(opts.tasks ?? [])) };
  const forms = {
    assertFormAccess: jest.fn(async (formId: string) => {
      if (!(opts.accessible ?? []).includes(formId)) throw new ForbiddenException();
    }),
  };
  const users = { findById: jest.fn(async () => opts.actor) };
  const svc = new ExcelAccessService(
    formModel as never,
    taskModel as never,
    forms as never,
    users as never,
  );
  return { svc, formModel, taskModel, users };
}

const user: Actor = { id: 7, role: UserRole.USER, email: 'Ana@x.com' };
const searchWidget = { widgets: [{ type: 'search', config: { excelUrl: ` ${URL} ` } }] };
// Subformulario con un campo de búsqueda anidado (childFields).
const nestedWidget = {
  widgets: [{ type: 'subform', config: { fields: [{ childFields: [{ excelUrl: URL }] }] } }],
};

describe('ExcelAccessService', () => {
  it('containsString encuentra la URL exacta a cualquier profundidad, no como substring', () => {
    expect(containsString(nestedWidget, URL)).toBe(true);
    expect(containsString({ a: `${URL}?otro=1` }, URL)).toBe(false);
  });

  it('URL ajena (no está en ningún formulario ni tarea) → 403', async () => {
    const { svc } = build({ actor: user, forms: [{ _id: 'f1', schema: { widgets: [] } }] });
    await expect(svc.assertCanSearch(URL, user)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('URL de un formulario accesible (incluso en un subformulario anidado) → permitido', async () => {
    const { svc } = build({
      actor: user,
      forms: [{ _id: 'f1', schema: nestedWidget }],
      accessible: ['f1'],
    });
    await expect(svc.assertCanSearch(URL, user)).resolves.toBeUndefined();
  });

  it('URL de un formulario NO asignado al usuario → 403', async () => {
    const { svc } = build({ actor: user, forms: [{ _id: 'f2', schema: searchWidget }] });
    await expect(svc.assertCanSearch(URL, user)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('URL de una tarea activa del usuario → permitido, buscando por su correo en minúscula', async () => {
    const { svc, taskModel } = build({ actor: user, tasks: [{ widgets: searchWidget.widgets }] });
    await expect(svc.assertCanSearch(URL, user)).resolves.toBeUndefined();
    const filter = JSON.stringify((taskModel.find.mock.calls[0] as unknown[])[0]);
    expect(filter).toContain('ana@x.com');
  });

  it('quien edita formularios usa cualquier URL (vista previa del constructor)', async () => {
    const admin: Actor = { id: 1, role: UserRole.ADMIN, email: 'a@x.com' };
    const { svc, formModel } = build({ actor: admin });
    await expect(svc.assertCanSearch(URL, admin)).resolves.toBeUndefined();
    expect(formModel.find).not.toHaveBeenCalled();
  });

  it('recuerda el permiso unos minutos (no recorre los formularios en cada tecla)', async () => {
    const { svc, users } = build({
      actor: user,
      forms: [{ _id: 'f1', schema: searchWidget }],
      accessible: ['f1'],
    });
    await svc.assertCanSearch(URL, user);
    await svc.assertCanSearch(URL, user);
    expect(users.findById).toHaveBeenCalledTimes(1);
  });
});

describe('Perfil propio: cambio de correo', () => {
  function buildAuth(role: UserRole) {
    const users = {
      findById: jest.fn(async () => ({ id: 7, role, email: 'ana@x.com' })),
      update: jest.fn(async (_id: number, changes: Record<string, unknown>) => ({ id: 7, ...changes })),
    };
    const auth = new AuthService(users as never, {} as never, {} as never, {} as never, {} as never);
    return { auth, users };
  }

  it('un usuario no admin no puede cambiar su correo → 403 y no se guarda nada', async () => {
    const { auth, users } = buildAuth(UserRole.USER);
    await expect(auth.updateOwnProfile(7, { email: 'otro@x.com' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(users.update).not.toHaveBeenCalled();
  });

  it('el mismo correo (otras mayúsculas) y el nombre sí se guardan', async () => {
    const { auth, users } = buildAuth(UserRole.USER);
    await auth.updateOwnProfile(7, { name: 'Ana', email: 'ANA@x.com' });
    expect(users.update).toHaveBeenCalledWith(7, { name: 'Ana', email: 'ANA@x.com' });
  });

  it('un admin sí cambia su correo', async () => {
    const { auth, users } = buildAuth(UserRole.ADMIN);
    await auth.updateOwnProfile(7, { email: 'nuevo@x.com' });
    expect(users.update).toHaveBeenCalledWith(7, { email: 'nuevo@x.com' });
  });
});
