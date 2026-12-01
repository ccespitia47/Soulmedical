import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

// Cambiar la contraseña desde "Mi perfil" exige la contraseña actual.
describe('Perfil propio: cambio de contraseña', () => {
  async function build() {
    const hash = await bcrypt.hash('Actual#2026', 4);
    const users = {
      findById: jest.fn(async () => ({ id: 7, role: 'user', email: 'ana@x.com', password: hash })),
      update: jest.fn(async (_id: number, changes: Record<string, unknown>) => ({ id: 7, ...changes })),
    };
    const auth = new AuthService(users as never, {} as never, {} as never, {} as never, {} as never);
    jest
      .spyOn(auth as unknown as { issueFinalToken: () => Promise<unknown> }, 'issueFinalToken')
      .mockResolvedValue({ access_token: 'nuevo' });
    return { auth, users };
  }

  it('sin la contraseña actual → 400 y no se guarda', async () => {
    const { auth, users } = await build();
    await expect(auth.updateOwnProfile(7, { password: 'Nueva#20261' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(users.update).not.toHaveBeenCalled();
  });

  it('con la contraseña actual equivocada → 400', async () => {
    const { auth, users } = await build();
    await expect(
      auth.updateOwnProfile(7, { password: 'Nueva#20261', currentPassword: 'otra' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.update).not.toHaveBeenCalled();
  });

  it('con la contraseña actual correcta se guarda y devuelve token nuevo', async () => {
    const { auth, users } = await build();
    const res = await auth.updateOwnProfile(7, {
      password: 'Nueva#20261',
      currentPassword: 'Actual#2026',
    });
    expect(users.update).toHaveBeenCalledWith(7, { password: 'Nueva#20261' });
    expect(res).toMatchObject({ access_token: 'nuevo' });
  });

  it('cambiar solo el nombre no pide la contraseña', async () => {
    const { auth, users } = await build();
    await auth.updateOwnProfile(7, { name: 'Ana' });
    expect(users.update).toHaveBeenCalledWith(7, { name: 'Ana' });
  });
});
