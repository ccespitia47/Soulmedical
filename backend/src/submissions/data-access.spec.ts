import '../auth/testing/test-env';
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { FormsService } from '../forms/forms.service';
import { FormsController } from '../forms/forms.controller';
import { SubmissionsService } from './submissions.service';
import { SubmissionsController } from './submissions.controller';
import { SubmissionUploadsController } from './submission-uploads.controller';
import { isBlockedUpload, isValidDeleteToken, signDeleteToken } from './upload-guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { PERMISSION_KEY } from '../auth/permissions.decorator';
import { Permission } from '../auth/permissions';
import { UserRole } from '../users/user.entity';

const proto = <T>(c: { prototype: T }) => c.prototype as Record<string, unknown>;
const guardsOf = (c: { prototype: unknown }, m: string) =>
  (Reflect.getMetadata(GUARDS_METADATA, proto(c)[m] as object) ?? []) as unknown[];
const permsOf = (c: { prototype: unknown }, m: string) =>
  Reflect.getMetadata(PERMISSION_KEY, proto(c)[m] as object) as Permission[] | undefined;

describe('Rutas: guards y permisos (bloque 2a)', () => {
  it('toggle-public exige FORMS_EDIT', () => {
    expect(guardsOf(FormsController, 'togglePublic')).toContain(PermissionsGuard);
    expect(permsOf(FormsController, 'togglePublic')).toEqual([Permission.FORMS_EDIT]);
  });

  it('ver asignaciones de un formulario exige FORMS_ASSIGN', () => {
    expect(guardsOf(FormsController, 'getAssignments')).toContain(PermissionsGuard);
    expect(permsOf(FormsController, 'getAssignments')).toEqual([Permission.FORMS_ASSIGN]);
  });

  it('listar envíos de un formulario exige REPORTS_VIEW', () => {
    expect(guardsOf(SubmissionsController, 'findByForm')).toContain(PermissionsGuard);
    expect(permsOf(SubmissionsController, 'findByForm')).toEqual([Permission.REPORTS_VIEW]);
  });

  it('POST /forms/:id/submit ya no acepta anónimos', () => {
    const guards = guardsOf(SubmissionsController, 'submit');
    expect(guards).toContain(JwtAuthGuard);
    expect(guards).not.toContain(OptionalJwtAuthGuard);
  });

  it('GET /submissions (todos los envíos) ya no existe', () => {
    expect(proto(SubmissionsController).findAll).toBeUndefined();
    expect(proto(SubmissionsService).findAll).toBeUndefined();
  });
});

describe('FormsService.assertFormAccess', () => {
  const check = (accessible: string[], formId: string, role: string) =>
    FormsService.prototype.assertFormAccess.call(
      { getAccessibleFormIds: async () => new Set(accessible) },
      formId,
      { id: 3, role },
    );

  it('admin y coordinador ven cualquier formulario', async () => {
    await expect(check([], 'f1', 'admin')).resolves.toBeUndefined();
    await expect(check([], 'f1', 'coordinator')).resolves.toBeUndefined();
  });

  it('el rol user solo ve los formularios asignados', async () => {
    await expect(check(['f1'], 'f1', 'user')).resolves.toBeUndefined();
    await expect(check(['f1'], 'f2', 'user')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('Controladores usan el chequeo de acceso', () => {
  it('GET /forms/:id de un formulario no asignado → 403', async () => {
    const forms = {
      assertFormAccess: jest.fn(async () => {
        throw new ForbiddenException();
      }),
      findOne: jest.fn(),
    };
    const ctrl = new FormsController(forms as never, {} as never);
    await expect(ctrl.findOne('f2', { user: { id: 3, role: 'user' } } as never)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(forms.findOne).not.toHaveBeenCalled();
  });

  it('submit y listado verifican acceso antes de tocar datos', async () => {
    const forms = { assertFormAccess: jest.fn(async () => { throw new ForbiddenException(); }) };
    const subs = { submit: jest.fn(), findByForm: jest.fn() };
    const ctrl = new SubmissionsController(subs as never, {} as never, forms as never);
    const req = { user: { id: 3, role: 'user' } };
    await expect(ctrl.submit('f2', { data: {} } as never, req as never)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ctrl.findByForm('f2', req as never)).rejects.toBeInstanceOf(ForbiddenException);
    expect(subs.submit).not.toHaveBeenCalled();
    expect(subs.findByForm).not.toHaveBeenCalled();
  });

  it('el listado tope 200 filas por página', async () => {
    const forms = { assertFormAccess: jest.fn(async () => undefined) };
    const subs = { findByForm: jest.fn(async () => ({})) };
    const ctrl = new SubmissionsController(subs as never, {} as never, forms as never);
    await ctrl.findByForm('f1', { user: { id: 1, role: 'admin' } } as never, '1', '100000');
    expect(subs.findByForm).toHaveBeenCalledWith('f1', 1, 200);
  });
});

describe('SubmissionsService.findOneForUser', () => {
  function build(sub: Record<string, unknown> | null, actor: Record<string, unknown> | null) {
    const model = { findById: jest.fn(async () => sub) };
    const forms = { assertFormAccess: jest.fn(async () => undefined) };
    const users = { findById: jest.fn(async () => actor) };
    const service = new SubmissionsService(model as never, forms as never, {} as never, {} as never, users as never, {} as never);
    return { service, forms };
  }
  const sub = { formId: 'f1', submittedById: 9, deletedAt: null };

  it('el autor ve su propio envío sin más permisos', async () => {
    const { service, forms } = build(sub, null);
    await expect(service.findOneForUser('s1', { id: 9, role: 'user' })).resolves.toBe(sub);
    expect(forms.assertFormAccess).not.toHaveBeenCalled();
  });

  it('otro usuario sin REPORTS_VIEW → 403', async () => {
    const { service } = build(sub, { role: UserRole.USER, permissions: [] });
    await expect(service.findOneForUser('s1', { id: 3, role: 'user' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('con REPORTS_VIEW además exige acceso al formulario', async () => {
    const { service, forms } = build(sub, { role: UserRole.USER, permissions: [Permission.REPORTS_VIEW] });
    await service.findOneForUser('s1', { id: 3, role: 'user' });
    expect(forms.assertFormAccess).toHaveBeenCalledWith('f1', { id: 3, role: 'user' });
  });

  it('un envío eliminado responde 404', async () => {
    const { service } = build({ ...sub, deletedAt: new Date() }, null);
    await expect(service.findOneForUser('s1', { id: 9 })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('Subidas públicas', () => {
  const fileId = '65a1b2c3d4e5f60718293a4b';

  function build(info: { kind: string | null; uploadDate: Date } | null, referenced = false) {
    const files = {
      uploadBuffer: jest.fn(async () => fileId),
      getInfo: jest.fn(async () => info),
      delete: jest.fn(async () => undefined),
    };
    const subs = { isFileReferencedSince: jest.fn(async () => referenced) };
    return { ctrl: new SubmissionUploadsController(files as never, subs as never), files };
  }
  const fresh = { kind: 'user_upload', uploadDate: new Date() };

  it('rechaza HTML, SVG, scripts y ejecutables; acepta PDF y video', () => {
    expect(isBlockedUpload('text/html', 'a.html')).toBe(true);
    expect(isBlockedUpload('image/svg+xml', 'logo.svg')).toBe(true);
    expect(isBlockedUpload('application/octet-stream', 'setup.EXE')).toBe(true);
    expect(isBlockedUpload('application/pdf', 'informe.pdf')).toBe(false);
    expect(isBlockedUpload('video/mp4', 'clip.mp4')).toBe(false);
  });

  it('la subida devuelve un deleteToken válido solo para ese archivo', async () => {
    const { ctrl } = build(fresh);
    const out = await ctrl.upload({ buffer: Buffer.from('x'), mimetype: 'application/pdf', size: 1, originalname: 'a.pdf' });
    expect(isValidDeleteToken(fileId, out.deleteToken)).toBe(true);
    expect(isValidDeleteToken('65a1b2c3d4e5f60718293a4c', out.deleteToken)).toBe(false);
  });

  it('la subida de un .html se rechaza', async () => {
    const { ctrl, files } = build(fresh);
    await expect(
      ctrl.upload({ buffer: Buffer.from('<b>'), mimetype: 'text/html', size: 3, originalname: 'x.html' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(files.uploadBuffer).not.toHaveBeenCalled();
  });

  it('borrar sin token → 403 y el archivo sigue existiendo', async () => {
    const { ctrl, files } = build({ kind: 'signature', uploadDate: new Date() });
    await expect(ctrl.remove(fileId)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ctrl.remove(fileId, 'token-falso')).rejects.toBeInstanceOf(ForbiddenException);
    expect(files.delete).not.toHaveBeenCalled();
  });

  it('con token: no borra firmas, archivos viejos ni archivos ya enviados', async () => {
    const token = signDeleteToken(fileId);
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    for (const [info, referenced] of [
      [{ kind: 'signature', uploadDate: new Date() }, false],
      [{ kind: 'user_upload', uploadDate: old }, false],
      [fresh, true],
    ] as const) {
      const { ctrl, files } = build(info, referenced);
      await expect(ctrl.remove(fileId, token)).rejects.toBeInstanceOf(ForbiddenException);
      expect(files.delete).not.toHaveBeenCalled();
    }
  });

  it('con token, subida reciente y sin envío: se borra', async () => {
    const { ctrl, files } = build(fresh);
    await ctrl.remove(fileId, signDeleteToken(fileId));
    expect(files.delete).toHaveBeenCalledWith(fileId);
  });
});
