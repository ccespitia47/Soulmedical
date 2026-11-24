import { SetMetadata } from '@nestjs/common';
import { Permission } from './permissions';

export const PERMISSION_KEY = 'permission';

/**
 * Marca un endpoint como requeridor de permiso. Con varios permisos basta
 * con tener CUALQUIERA de ellos (ej. crear formulario: forms_create o
 * forms_duplicate, porque duplicar es crear una copia).
 */
export const RequirePermission = (...perms: [Permission, ...Permission[]]) =>
  SetMetadata(PERMISSION_KEY, perms);
