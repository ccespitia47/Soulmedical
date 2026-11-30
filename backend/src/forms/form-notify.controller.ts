import { Body, Controller, Param, Post, Request, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FormNotifyService, type NotifyFormBody } from './form-notify.service';

@Controller('forms')
export class FormNotifyController {
  constructor(private readonly notifier: FormNotifyService) {}

  /**
   * Envía UNA notificación (plantilla `templateId`) del formulario tras
   * llenarlo. Requiere acceso al formulario; asunto, cuerpo y destinatarios
   * salen de la plantilla guardada.
   */
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':id/notify')
  notify(
    @Param('id') id: string,
    @Body() body: NotifyFormBody,
    @Request() req: { user: { id: number; role?: string } },
  ) {
    return this.notifier.notify(id, body, req.user);
  }
}
