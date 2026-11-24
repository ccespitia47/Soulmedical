import { Body, Controller, Get, Header, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PushService, SubscriptionInput } from './push.service';

type AuthReq = { user: { id: number | string } };

@UseGuards(JwtAuthGuard)
@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  /**
   * Clave pública VAPID. Se sirve por API (no como variable de build) para
   * que, si se cambian las claves, el navegador reciba siempre la correcta
   * sin recompilar el frontend. `key: null` = push deshabilitado.
   */
  @Get('key')
  @Header('Cache-Control', 'private, no-store')
  getKey() {
    return { key: this.push.getPublicKey() };
  }

  @Post('subscribe')
  @HttpCode(204)
  async subscribe(@Req() req: AuthReq, @Body() body: SubscriptionInput) {
    await this.push.subscribe(Number(req.user.id), body ?? {});
  }

  @Post('unsubscribe')
  @HttpCode(204)
  async unsubscribe(@Req() req: AuthReq, @Body() body: { endpoint?: unknown }) {
    await this.push.unsubscribe(Number(req.user.id), body?.endpoint);
  }

  /** "Enviarme una prueba": resultado por dispositivo, para soporte. */
  @Post('test')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async test(@Req() req: AuthReq) {
    const results = await this.push.sendToUser(Number(req.user.id), {
      title: 'SoulForms',
      body: 'Notificación de prueba: los avisos están funcionando.',
      url: '/',
      tag: 'soulforms-test',
    });
    return { enabled: this.push.enabled, results };
  }
}
