import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ApiKey, ApiKeyDocument } from '../api-keys/api-key.schema';
import { UsersService } from '../users/users.service';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    @InjectModel(ApiKey.name) private readonly apiKeyModel: Model<ApiKeyDocument>,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const key = request.headers['x-api-key'];
    if (!key) return false;
    const found = await this.apiKeyModel.findOne({ key, isActive: true });
    if (!found) return false;

    // La key actúa en nombre de su dueño: si el dueño ya no existe, fue
    // eliminado o está inactivo, la key deja de servir. Antes se dejaba pasar
    // con un req.user mínimo y una persona dada de baja seguía leyendo datos
    // (exports, archivos) con la key que creó.
    const owner = await this.usersService
      .findById(Number(found.createdById))
      .catch(() => null);
    if (!owner || !owner.isActive || owner.deletedAt) return false;

    // Popula req.user con el owner para que los controllers que leen
    // req.user.id (POST /forms → createdById, etc.) funcionen igual que con JWT.
    request.user = {
      id: owner.id,
      email: owner.email,
      role: owner.role,
      name: owner.name,
      authSource: 'api_key',
      apiKeyName: found.name,
    };
    return true;
  }
}
