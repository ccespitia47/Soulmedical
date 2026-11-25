import { Module, OnModuleInit, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MongooseModule } from '@nestjs/mongoose';
import { ApiKey, ApiKeySchema } from '../api-keys/api-key.schema';
import { User } from './user.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { EmailModule } from '../email/email.module';
import { AdminAuditModule } from '../admin-audit/admin-audit.module';
import { FormsModule } from '../forms/forms.module';
import { TotpService } from '../auth/totp.service';

/**
 * forwardRef() en AdminAuditModule para romper el ciclo:
 *   UsersModule → AdminAuditModule (para users.controller escribir bitacora)
 *   AdminAuditModule → UsersModule (para PermissionsGuard leer permisos)
 *
 * Mismo patrón con FormsModule:
 *   UsersModule → FormsModule (para users.controller usar AssignmentsTreeService)
 *   FormsModule → UsersModule (FormsService/OTP usa UsersService)
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    // UsersService desactiva las API keys de un usuario al eliminarlo.
    MongooseModule.forFeature([{ name: ApiKey.name, schema: ApiKeySchema }]),
    EmailModule,
    forwardRef(() => AdminAuditModule),
    forwardRef(() => FormsModule),
  ],
  // TotpService no tiene dependencias: se provee aquí también (en vez de
  // importar AuthModule, que ya importa UsersModule → ciclo).
  providers: [UsersService, TotpService],
  controllers: [UsersController],
  exports: [UsersService],
})
export class UsersModule implements OnModuleInit {
  constructor(private usersService: UsersService) {}

  async onModuleInit() {
    await this.usersService.seedAdmin();
  }
}
