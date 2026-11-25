import './testing/test-env';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BadRequestException } from '@nestjs/common';
import { RolesGuard } from './roles.guard';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';
import { JwtOrApiKeyGuard } from './jwt-or-api-key.guard';
import { AuthService } from './auth.service';
import { UserRole } from '../users/user.entity';

function ctx(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = (roles?: UserRole[]) =>
    new RolesGuard({ getAllAndOverride: () => roles } as unknown as Reflector);

  it('sin @Roles deja pasar', () => {
    expect(guard().canActivate(ctx({}))).toBe(true);
  });

  it('exige uno de los roles pedidos', () => {
    expect(guard([UserRole.ADMIN]).canActivate(ctx({ user: { role: 'admin' } }))).toBe(true);
    expect(() => guard([UserRole.ADMIN]).canActivate(ctx({ user: { role: 'user' } }))).toThrow(ForbiddenException);
    expect(() => guard([UserRole.ADMIN]).canActivate(ctx({}))).toThrow(ForbiddenException);
  });
});

describe('OptionalJwtAuthGuard', () => {
  it('un token inválido no tumba la petición: queda sin usuario', () => {
    const g = new OptionalJwtAuthGuard();
    expect(g.handleRequest(new Error('jwt malformed'), false)).toBeNull();
    expect(g.handleRequest(null, { id: 1 })).toEqual({ id: 1 });
  });
});

describe('JwtOrApiKeyGuard', () => {
  it('pasa con API key válida sin mirar el JWT', async () => {
    const jwt = { canActivate: jest.fn() };
    const g = new JwtOrApiKeyGuard({ canActivate: async () => true } as never, jwt as never);
    await expect(g.canActivate(ctx({}))).resolves.toBe(true);
    expect(jwt.canActivate).not.toHaveBeenCalled();
  });

  it('sin key cae al JWT; si el JWT falla, no pasa', async () => {
    const noKey = { canActivate: async () => false };
    const ok = new JwtOrApiKeyGuard(noKey as never, { canActivate: async () => true } as never);
    const bad = new JwtOrApiKeyGuard(noKey as never, {
      canActivate: async () => {
        throw new Error('401');
      },
    } as never);
    await expect(ok.canActivate(ctx({}))).resolves.toBe(true);
    await expect(bad.canActivate(ctx({}))).resolves.toBe(false);
  });
});

describe('AuthService: registro y recuperación de contraseña', () => {
  const active = { id: 4, name: 'Luz', email: 'luz@x.co', isActive: true };
  let users: Record<string, jest.Mock>;
  let email: { sendPasswordReset: jest.Mock };
  let service: AuthService;

  beforeEach(() => {
    users = {
      create: jest.fn(async () => ({})),
      findByEmail: jest.fn(async () => active),
      setResetToken: jest.fn(async () => undefined),
      findByResetToken: jest.fn(),
      updatePasswordAndClearToken: jest.fn(async () => undefined),
      findById: jest.fn(async () => ({ ...active, role: 'user', permissions: [] })),
    };
    email = { sendPasswordReset: jest.fn(async () => undefined) };
    service = new AuthService(users as never, {} as never, email as never, {} as never, {} as never);
  });

  it('el registro crea la cuenta inactiva y como usuario', async () => {
    await service.register({ name: 'X', email: 'x@x.co', password: '123456' } as never);
    expect(users.create).toHaveBeenCalledWith('X', 'x@x.co', '123456', UserRole.USER, false, undefined);
  });

  it('olvidé mi contraseña responde igual exista o no el correo', async () => {
    const a = await service.forgotPassword({ email: 'luz@x.co' });
    users.findByEmail.mockResolvedValueOnce(null);
    const b = await service.forgotPassword({ email: 'nadie@x.co' });
    expect(a).toEqual(b);
    expect(email.sendPasswordReset).toHaveBeenCalledTimes(1);
  });

  it('el reset rechaza tokens vencidos y acepta los vigentes', async () => {
    users.findByResetToken.mockResolvedValueOnce({ ...active, resetTokenExpiresAt: new Date(Date.now() - 1000) });
    await expect(service.resetPassword({ token: 't', password: 'nueva123' })).rejects.toBeInstanceOf(BadRequestException);
    users.findByResetToken.mockResolvedValueOnce({ ...active, resetTokenExpiresAt: new Date(Date.now() + 60_000) });
    await expect(service.resetPassword({ token: 't', password: 'nueva123' })).resolves.toMatchObject({ success: true });
    expect(users.updatePasswordAndClearToken).toHaveBeenCalledWith(4, 'nueva123');
  });

  it('el perfil devuelve los permisos efectivos', async () => {
    await expect(service.getProfile(4)).resolves.toMatchObject({ id: 4, email: 'luz@x.co', permissions: [] });
  });
});
