import { isSessionPayload } from './session-token';
import { LoginAttemptsService, loginKey } from './login-attempts.service';

describe('isSessionPayload', () => {
  const session = { sub: 1, email: 'a@x.co', role: 'admin' };

  it('acepta sesiones nuevas y las emitidas antes del cambio', () => {
    expect(isSessionPayload({ ...session, typ: 'session', tv: 2 })).toBe(true);
    expect(isSessionPayload(session)).toBe(true);
  });

  it.each([
    ['pendingToken', { sub: 1, stage: '2fa_pending' }],
    ['sesión con stage', { ...session, stage: '2fa_setup' }],
    ['formulario público', { scope: 'public_form', formId: 'f', email: 'a@x.co' }],
    ['con audience', { ...session, aud: 'soulforms:2fa' }],
    ['sin sub', { email: 'a@x.co', role: 'admin' }],
    ['sub texto', { ...session, sub: '1' }],
    ['typ distinto', { ...session, typ: 'refresh' }],
    ['nulo', null],
  ])('rechaza %s', (_label, payload) => {
    expect(isSessionPayload(payload)).toBe(false);
  });
});

describe('LoginAttemptsService', () => {
  it('bloquea tras 10 fallos y un acierto reinicia el contador', () => {
    const s = new LoginAttemptsService();
    const key = loginKey(' Ana@X.co ');
    expect(key).toBe(loginKey('ana@x.co'));
    for (let i = 0; i < 9; i++) s.recordFailure(key);
    expect(() => s.assertAllowed(key)).not.toThrow();
    s.recordFailure(key);
    expect(() => s.assertAllowed(key)).toThrow(/Demasiados intentos/);
    s.reset(key);
    expect(() => s.assertAllowed(key)).not.toThrow();
  });

  it('la ventana de 15 minutos vence', () => {
    jest.useFakeTimers();
    const s = new LoginAttemptsService();
    for (let i = 0; i < 10; i++) s.recordFailure('k');
    jest.advanceTimersByTime(15 * 60_000 + 1);
    expect(() => s.assertAllowed('k')).not.toThrow();
    jest.useRealTimers();
  });
});
