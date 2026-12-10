import { BadRequestException } from '@nestjs/common';
import { UsersService, toPublicUser } from './users.service';
import { User, UserRole } from './user.entity';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 7,
    name: 'Ana',
    email: 'ana@x.co',
    password: 'hash',
    role: UserRole.USER,
    isActive: true,
    permissions: [],
    resetToken: 'reset-123',
    resetTokenExpiresAt: new Date(),
    totpSecret: 'SECRETO2FA',
    totpEnabled: true,
    totpLastStep: 123,
    totpExempt: false,
    tokenVersion: 0,
    documentNumber: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    deletedById: null,
    ...overrides,
  };
}

describe('UsersService (seguridad)', () => {
  let user: User;
  let repo: {
    findOne: jest.Mock;
    update: jest.Mock;
    increment: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let apiKeyModel: { updateMany: jest.Mock };
  let service: UsersService;

  beforeEach(() => {
    user = makeUser();
    repo = {
      findOne: jest.fn(async () => ({ ...user })),
      update: jest.fn(async (_id: number, changes: Partial<User>) => Object.assign(user, changes)),
      increment: jest.fn(async () => {
        user.tokenVersion += 1;
      }),
      count: jest.fn(async () => 0),
      create: jest.fn((u: Partial<User>) => u),
      save: jest.fn(async (u: Partial<User>) => ({ ...u, id: 1 })),
      createQueryBuilder: jest.fn(() => ({
        where: () => ({ andWhere: () => ({ getCount: async () => 0 }), orderBy: () => ({ addOrderBy: () => ({ getOne: async () => null }) }) }),
      })),
    };
    apiKeyModel = { updateMany: jest.fn(async () => ({})) };
    const emailService = { sendTwoFactorResetNotice: jest.fn(async () => undefined) };
    service = new UsersService(repo as never, emailService as never, apiKeyModel as never);
  });

  it.each([undefined, null, NaN, 0, -1, 1.5, '3'])('findById(%p) lanza en vez de devolver el primer usuario', async (bad) => {
    await expect(service.findById(bad as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.findOne).not.toHaveBeenCalled();
  });

  it('cambiar la contraseña sube tokenVersion; editar el nombre no', async () => {
    await service.update(7, { name: 'Ana María' });
    expect(repo.increment).not.toHaveBeenCalled();
    await service.update(7, { password: 'nueva-clave' });
    expect(repo.increment).toHaveBeenCalledWith({ id: 7 }, 'tokenVersion', 1);
  });

  it('restablecer contraseña por correo, desactivar y eliminar suben tokenVersion', async () => {
    await service.updatePasswordAndClearToken(7, 'nueva-clave');
    await service.toggleActive(7);
    await service.remove(7, 1);
    expect(repo.increment).toHaveBeenCalledTimes(3);
  });

  it('eliminar un usuario desactiva sus API keys', async () => {
    await service.remove(7, 1);
    expect(apiKeyModel.updateMany).toHaveBeenCalledWith({ createdById: 7, isActive: true }, { isActive: false });
  });

  it('el reset de 2FA por un admin cierra sesiones; el auto-reset no', async () => {
    await service.resetTotp(7);
    expect(repo.increment).not.toHaveBeenCalled();
    await service.resetTotp(7, 1);
    expect(repo.increment).toHaveBeenCalledTimes(1);
  });

  it('las respuestas no incluyen contraseña, semilla 2FA ni token de reset', async () => {
    const out = await service.update(7, { name: 'Otro' });
    for (const k of ['password', 'totpSecret', 'totpLastStep', 'tokenVersion', 'resetToken', 'resetTokenExpiresAt']) {
      expect(out).not.toHaveProperty(k);
    }
    expect(toPublicUser(makeUser())).toMatchObject({ id: 7, email: 'ana@x.co', totpEnabled: true });
  });

  it('findSessionUser cachea y una escritura invalida la caché', async () => {
    await service.findSessionUser(7);
    await service.findSessionUser(7);
    expect(repo.findOne).toHaveBeenCalledTimes(1);
    await service.bumpTokenVersion(7);
    await service.findSessionUser(7);
    expect(repo.findOne).toHaveBeenCalledTimes(2);
  });

  describe('seedAdmin', () => {
    const env = { ...process.env };
    afterEach(() => {
      process.env = { ...env };
    });

    it('sin SEED_ADMIN_* no crea ningún usuario', async () => {
      delete process.env.SEED_ADMIN_EMAIL;
      delete process.env.SEED_ADMIN_PASSWORD;
      await service.seedAdmin();
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('con SEED_ADMIN_* y la tabla vacía crea el admin desde el entorno', async () => {
      process.env.SEED_ADMIN_EMAIL = 'admin@empresa.co';
      process.env.SEED_ADMIN_PASSWORD = 'clave-desde-env';
      repo.findOne.mockResolvedValue(null); // tabla vacía
      await service.seedAdmin();
      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ email: 'admin@empresa.co', role: UserRole.ADMIN }));
    });
  });
});
