import { IsNull } from 'typeorm';
import { UsersService } from './users.service';

// La pantalla Usuarios no muestra a los eliminados (soft delete): siguen en
// la base por trazabilidad, pero ya no son usuarios.
describe('UsersService.findAll', () => {
  it('excluye los usuarios eliminados', async () => {
    const repo = { find: jest.fn(async () => []) };
    const service = new UsersService(repo as never, {} as never, {} as never);
    await service.findAll();
    expect(repo.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: IsNull() } }),
    );
  });
});
