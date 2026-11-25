import { Controller, Get, Ip } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { applyTrustProxy } from './trust-proxy';

@Controller('ping')
class PingController {
  @Get()
  ping(@Ip() ip: string) {
    return { ip };
  }
}

/**
 * Simula Caddy: las peticiones llegan desde loopback con X-Forwarded-For.
 * Antes todos compartían el contador de la IP de Caddy y se rechazaban
 * peticiones legítimas con 429.
 */
describe('trust proxy + throttle por IP', () => {
  let app: NestExpressApplication;
  let base: string;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])],
      controllers: [PingController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();
    app = mod.createNestApplication<NestExpressApplication>();
    applyTrustProxy(app);
    await app.listen(0);
    base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  const ping = (clientIp: string) =>
    fetch(`${base}/ping`, { headers: { 'X-Forwarded-For': clientIp } });

  it('req.ip es la IP del cliente, no la del proxy', async () => {
    expect(await (await ping('203.0.113.9')).json()).toEqual({ ip: '203.0.113.9' });
  });

  it('dos IPs tienen contadores independientes', async () => {
    expect((await ping('198.51.100.1')).status).toBe(200);
    expect((await ping('198.51.100.1')).status).toBe(200);
    expect((await ping('198.51.100.1')).status).toBe(429);
    // Otra persona detrás del mismo Caddy no queda bloqueada.
    expect((await ping('198.51.100.2')).status).toBe(200);
  });
});
