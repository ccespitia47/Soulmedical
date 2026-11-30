import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { GraphTokenService } from './graph-token.service';

@Module({
  // Sin controlador: POST /email/send se eliminó (bloque 2c). Los correos los
  // arman los servicios (formularios, consentimientos, tareas) en el servidor.
  providers: [EmailService, GraphTokenService],
  exports: [EmailService, GraphTokenService],
})
export class EmailModule {}
