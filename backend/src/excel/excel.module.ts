import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExcelController } from './excel.controller';
import { ExcelService } from './excel.service';
import { ExcelCacheService } from './excel-cache.service';
import { ExcelAccessService } from './excel-access.service';
import { EmailModule } from '../email/email.module';
import { UsersModule } from '../users/users.module';
import { AdminAuditModule } from '../admin-audit/admin-audit.module';
import { FormsModule } from '../forms/forms.module';
import { Task, TaskSchema } from '../tasks/task.schema';
import { PermissionsGuard } from '../auth/permissions.guard';

@Module({
  imports: [
    EmailModule, // exporta GraphTokenService
    UsersModule, // necesario para PermissionsGuard (verifica permisos vs DB)
    AdminAuditModule, // audit trail obligatorio para /excel/* (fix I4)
    FormsModule, // FormsService (acceso a formularios) + modelo Form
    // Modelo Task (mismo name+schema que TasksModule; mongoose lo reutiliza).
    MongooseModule.forFeature([{ name: Task.name, schema: TaskSchema }]),
  ],
  controllers: [ExcelController],
  providers: [ExcelService, ExcelCacheService, ExcelAccessService, PermissionsGuard],
})
export class ExcelModule {}
