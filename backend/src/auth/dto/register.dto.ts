import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';
import { UserRole } from '../../users/user.entity';

export class RegisterDto {
  @IsNotEmpty({ message: 'El nombre es requerido' })
  name: string;

  @IsEmail({}, { message: 'Correo electrónico no válido' })
  email: string;

  @IsNotEmpty({ message: 'La contraseña es requerida' })
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;

  @IsString({ message: 'El documento de identidad es requerido' })
  @Matches(/\S/, { message: 'El documento de identidad es requerido' })
  documentNumber: string;

  @IsOptional()
  @IsEnum(UserRole, { message: 'Rol no válido' })
  role?: UserRole;
}
