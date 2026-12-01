import './testing/test-env';
import { Controller, Get, INestApplication, Req, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { OTP } from 'otplib';
import * as bcrypt from 'bcrypt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy, JWT_SECRET } from './jwt.strategy';
import { JwtAuthGuard } from './jwt-auth.guard';
import { TotpService } from './totp.service';
import { LoginAttemptsService } from './login-attempts.service';
import { AUD_PUBLIC_FORM } from './session-token';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';

/** Endpoint de prueba con el mismo guard que GET /submissions, /tasks, etc. */
@Controller('probe')
class ProbeController {
  @UseGuards(JwtAuthGuard)
  @Get()
  me(@Req() req: { user: unknown }) {
    return req.user;
  }
}

type FakeUser = {
  id: number;
  name: string;
  email: string;
  password: string;
  role: string;
  isActive: boolean;
  deletedAt: Date | null;
  totpSecret: string | null;
  totpEnabled: boolean;
  totpLastStep: number | null;
  tokenVersion: number;
  permissions: string[];
};

const otp = new OTP({ strategy: 'totp' });
const PASSWORD = 'clave-correcta';

describe('Sesiones y 2FA (HTTP)', () => {
  let app: INestApplication;
  let base: string;
  let users: FakeUser[];
  let jwt: JwtService;
  let attempts: LoginAttemptsService;

  const byId = (id: number) => users.find((u) => u.id === id) ?? null;
  const usersService = {
    findByEmail: jest.fn(async (email: string) =>
      users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase()) ?? null),
    findById: jest.fn(async (id: number) => {
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Id de usuario inválido');
      return byId(id);
    }),
    findSessionUser: jest.fn(async (id: number) => byId(id)),
    setTotpLastStep: jest.fn(async (id: number, step: number) => {
      byId(id)!.totpLastStep = step;
    }),
    enableTotp: jest.fn(async (id: number) => {
      byId(id)!.totpEnabled = true;
    }),
    setTotpSecret: jest.fn(async (id: number, secret: string) => {
      byId(id)!.totpSecret = secret;
    }),
    update: jest.fn(async (id: number, changes: Partial<FakeUser>) => {
      const u = byId(id)!;
      if (changes.password) u.tokenVersion += 1;
      Object.assign(u, { ...changes, password: u.password });
      return { id: u.id, name: u.name, email: u.email, role: u.role };
    }),
  };

  const post = (path: string, body: unknown, token?: string) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body ?? {}),
    });
  const probe = (token: string) =>
    fetch(`${base}/probe`, { headers: { Authorization: `Bearer ${token}` } });

  async function loginWith2FA(user: FakeUser): Promise<string> {
    // Estas pruebas no son de reutilización de códigos (esa va aparte):
    // cada login arranca sin time-step usado.
    user.totpLastStep = null;
    const login = await (await post('/auth/login', { email: user.email, password: PASSWORD })).json();
    const code = await otp.generate({ secret: user.totpSecret! });
    const res = await post('/auth/2fa/verify-login', { pendingToken: login.pendingToken, code });
    const body = await res.json();
    if (res.status !== 201) throw new Error(`login 2FA falló: ${res.status} ${JSON.stringify(body)}`);
    return body.access_token;
  }

  beforeAll(async () => {
    const hash = await bcrypt.hash(PASSWORD, 4);
    const base2fa = { password: hash, deletedAt: null, totpLastStep: null, tokenVersion: 0, permissions: [] };
    users = [
      { id: 1, name: 'Admin', email: 'admin@x.co', role: 'admin', isActive: true, totpSecret: otp.generateSecret(), totpEnabled: true, ...base2fa },
      { id: 2, name: 'Nuevo', email: 'nuevo@x.co', role: 'user', isActive: true, totpSecret: null, totpEnabled: false, ...base2fa },
      { id: 3, name: 'Coord', email: 'coord@x.co', role: 'coordinator', isActive: true, totpSecret: otp.generateSecret(), totpEnabled: true, ...base2fa },
    ];

    const mod = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: JWT_SECRET, signOptions: { expiresIn: '30m' } })],
      controllers: [AuthController, ProbeController],
      providers: [
        AuthService,
        JwtStrategy,
        TotpService,
        LoginAttemptsService,
        { provide: UsersService, useValue: usersService },
        { provide: EmailService, useValue: {} },
      ],
    }).compile();

    app = mod.createNestApplication();
    await app.listen(0);
    const addr = app.getHttpServer().address() as { port: number };
    base = `http://127.0.0.1:${addr.port}`;
    jwt = mod.get(JwtService);
    attempts = mod.get(LoginAttemptsService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    attempts['failures'].clear();
  });

  it('el pendingToken (solo contraseña) NO sirve para /auth/refresh ni para leer datos', async () => {
    const login = await (await post('/auth/login', { email: 'admin@x.co', password: PASSWORD })).json();
    expect(login.pendingToken).toBeDefined();
    expect((await post('/auth/refresh', {}, login.pendingToken)).status).toBe(401);
    expect((await probe(login.pendingToken)).status).toBe(401);
  });

  it('el setupToken tampoco abre sesión', async () => {
    const login = await (await post('/auth/login', { email: 'nuevo@x.co', password: PASSWORD })).json();
    expect(login.setupToken).toBeDefined();
    expect((await post('/auth/refresh', {}, login.setupToken)).status).toBe(401);
    expect((await probe(login.setupToken)).status).toBe(401);
  });

  it('alta del 2FA: QR con el setupToken, confirmar con el código y queda sesión', async () => {
    const login = await (await post('/auth/login', { email: 'nuevo@x.co', password: PASSWORD })).json();
    const setup = await (await post('/auth/2fa/setup', { setupToken: login.setupToken })).json();
    expect(setup.qrDataUrl).toMatch(/^data:image\/png/);
    const bad = await post('/auth/2fa/confirm-setup', { setupToken: login.setupToken, code: '000000' });
    expect(bad.status).toBe(401);
    const code = await otp.generate({ secret: setup.secret });
    const ok = await post('/auth/2fa/confirm-setup', { setupToken: login.setupToken, code });
    expect(ok.status).toBe(201);
    expect((await probe((await ok.json()).access_token)).status).toBe(200);
    expect(users[1].totpEnabled).toBe(true);
  });

  it('un pendingToken no sirve como setupToken ni al revés', async () => {
    const login = await (await post('/auth/login', { email: 'admin@x.co', password: PASSWORD })).json();
    expect((await post('/auth/2fa/setup', { setupToken: login.pendingToken })).status).toBe(401);
    const session = await loginWith2FA(users[0]);
    expect((await post('/auth/2fa/verify-login', { pendingToken: session, code: '123456' })).status).toBe(401);
  });

  it('cambiar la contraseña propia devuelve un token nuevo; el viejo deja de servir', async () => {
    const token = await loginWith2FA(users[2]);
    const res = await fetch(`${base}/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: 'otra-clave-nueva', currentPassword: PASSWORD }),
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.access_token).toEqual(expect.any(String));
    expect((await probe(token)).status).toBe(401);
    expect((await probe(body.access_token)).status).toBe(200);
  });

  it('editar solo el nombre no devuelve token ni cierra la sesión', async () => {
    const token = await loginWith2FA(users[2]);
    const res = await fetch(`${base}/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: 'Coordinadora' }),
    });
    expect((await res.json()).access_token).toBeUndefined();
    expect((await probe(token)).status).toBe(200);
  });

  it('el token de formulario público no da sesión (antes daba la del admin)', async () => {
    const publicToken = jwt.sign(
      { scope: 'public_form', formId: 'f1', email: 'externo@x.co' },
      { audience: AUD_PUBLIC_FORM, expiresIn: '30m' },
    );
    expect((await post('/auth/refresh', {}, publicToken)).status).toBe(401);
    expect((await probe(publicToken)).status).toBe(401);
  });

  it('un token sin `sub` o con `stage` se rechaza aunque esté bien firmado', async () => {
    expect((await probe(jwt.sign({ email: 'a@x.co', role: 'admin' }))).status).toBe(401);
    expect((await probe(jwt.sign({ sub: 1, email: 'a@x.co', role: 'admin', stage: '2fa_pending' }))).status).toBe(401);
  });

  it('el login completo con 2FA funciona y el rol sale de la BD', async () => {
    const token = await loginWith2FA(users[0]);
    const res = await probe(token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 1, email: 'admin@x.co', role: 'admin', name: 'Admin' });
    expect((await post('/auth/refresh', {}, token)).status).toBe(201);
  });

  it('el mismo código TOTP usado dos veces: el segundo falla', async () => {
    const user = users[2];
    user.totpLastStep = null;
    const code = await otp.generate({ secret: user.totpSecret! });
    const first = await (await post('/auth/login', { email: user.email, password: PASSWORD })).json();
    expect((await post('/auth/2fa/verify-login', { pendingToken: first.pendingToken, code })).status).toBe(201);
    const second = await (await post('/auth/login', { email: user.email, password: PASSWORD })).json();
    expect((await post('/auth/2fa/verify-login', { pendingToken: second.pendingToken, code })).status).toBe(401);
  });

  it('usuario desactivado o eliminado: su token deja de funcionar en la siguiente petición', async () => {
    const token = await loginWith2FA(users[0]);
    expect((await probe(token)).status).toBe(200);
    users[0].isActive = false;
    expect((await probe(token)).status).toBe(401);
    users[0].isActive = true;
    users[0].deletedAt = new Date();
    expect((await probe(token)).status).toBe(401);
    users[0].deletedAt = null;
  });

  it('cambiar tokenVersion (contraseña, desactivar, reset 2FA) invalida las sesiones viejas', async () => {
    const token = await loginWith2FA(users[0]);
    users[0].tokenVersion += 1;
    expect((await probe(token)).status).toBe(401);
    const fresh = await loginWith2FA(users[0]);
    expect((await probe(fresh)).status).toBe(200);
  });

  it('las sesiones emitidas antes del cambio (sin typ/tv) siguen valiendo mientras tv sea 0', async () => {
    const user = users[2];
    user.tokenVersion = 0;
    const legacy = jwt.sign({ sub: user.id, email: user.email, role: user.role });
    expect((await probe(legacy)).status).toBe(200);
    user.tokenVersion = 1;
    expect((await probe(legacy)).status).toBe(401);
    user.tokenVersion = 0;
  });

  it('correo inexistente y contraseña errada responden igual', async () => {
    const a = await post('/auth/login', { email: 'nadie@x.co', password: 'loquesea' });
    const b = await post('/auth/login', { email: 'admin@x.co', password: 'otra-clave' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect((await a.json()).message).toBe((await b.json()).message);
  });

  it('10 contraseñas erradas bloquean esa cuenta con 429, sin afectar a otras', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await post('/auth/login', { email: 'coord@x.co', password: 'mala' })).status).toBe(401);
    }
    expect((await post('/auth/login', { email: 'coord@x.co', password: PASSWORD })).status).toBe(429);
    expect((await post('/auth/login', { email: 'nuevo@x.co', password: PASSWORD })).status).toBe(201);
  });
});
