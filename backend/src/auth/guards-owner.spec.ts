import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeyGuard } from './api-key.guard';
import { PermissionsGuard } from './permissions.guard';
import { Permission } from './permissions';

function ctx(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

const owner = { id: 5, email: 'o@x.co', role: 'admin', name: 'Owner', isActive: true, deletedAt: null, permissions: [] };

describe('ApiKeyGuard', () => {
  const keyModel = { findOne: jest.fn(async () => ({ name: 'Power BI', createdById: 5 })) };

  it('key válida de un dueño activo: pasa y req.user es el dueño', async () => {
    const guard = new ApiKeyGuard(keyModel as never, { findById: async () => owner } as never);
    const req: Record<string, unknown> = { headers: { 'x-api-key': 'sk_1' } };
    await expect(guard.canActivate(ctx(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({ id: 5, authSource: 'api_key' });
  });

  it.each([
    ['eliminado', { ...owner, deletedAt: new Date() }],
    ['inactivo', { ...owner, isActive: false }],
    ['inexistente', null],
  ])('key de un dueño %s: no pasa', async (_label, found) => {
    const guard = new ApiKeyGuard(keyModel as never, { findById: async () => found } as never);
    await expect(guard.canActivate(ctx({ headers: { 'x-api-key': 'sk_1' } }))).resolves.toBe(false);
  });
});

describe('PermissionsGuard', () => {
  const reflector = { getAllAndOverride: () => Permission.FORMS_CREATE } as unknown as Reflector;

  it('rechaza a un usuario inactivo aunque tenga el permiso', async () => {
    const guard = new PermissionsGuard(reflector, { findById: async () => ({ ...owner, isActive: false }) } as never);
    await expect(guard.canActivate(ctx({ user: { id: 5 } }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deja pasar a un admin activo', async () => {
    const guard = new PermissionsGuard(reflector, { findById: async () => owner } as never);
    await expect(guard.canActivate(ctx({ user: { id: 5 } }))).resolves.toBe(true);
  });
});
