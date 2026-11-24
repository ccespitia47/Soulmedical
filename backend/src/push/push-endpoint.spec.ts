import { isAllowedPushEndpoint, pushServiceName } from './push-endpoint';
import { derivePublicKey, loadVapidConfig, normalizeVapidKey } from './vapid';
import { generateVAPIDKeys } from 'web-push';

describe('isAllowedPushEndpoint', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://web.push.apple.com/QGx',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ])('acepta %s', (url) => expect(isAllowedPushEndpoint(url)).toBe(true));

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://localhost:3001/api',
    'https://fcm.googleapis.com.evil.com/x',
    'https://evilnotify.windows.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://user:pw@fcm.googleapis.com/x',
    'no-es-url',
    42,
    undefined,
  ])('rechaza %s', (url) => expect(isAllowedPushEndpoint(url)).toBe(false));

  it('nombra el servicio', () => {
    expect(pushServiceName('https://web.push.apple.com/x')).toBe('Apple');
    expect(pushServiceName('https://fcm.googleapis.com/x')).toBe('Chrome/Android');
  });
});

describe('VAPID', () => {
  const pair = generateVAPIDKeys();

  it('deriva la misma pública que genera web-push', () => {
    expect(derivePublicKey(pair.privateKey)).toBe(pair.publicKey);
  });

  it('normaliza comillas, espacios y relleno', () => {
    expect(normalizeVapidKey(` "${pair.privateKey}=" \n`)).toBe(pair.privateKey);
  });

  it('sin variables, push deshabilitado', () => {
    expect(loadVapidConfig({})).toBeNull();
  });

  it('rechaza subject mailto', () => {
    expect(
      loadVapidConfig({ VAPID_PRIVATE_KEY: pair.privateKey, VAPID_SUBJECT: 'mailto:a@b.co' }),
    ).toBeNull();
  });

  it('config válida', () => {
    const cfg = loadVapidConfig({
      VAPID_PRIVATE_KEY: pair.privateKey,
      VAPID_SUBJECT: 'https://soulforms.com.co',
    });
    expect(cfg?.publicKey).toBe(pair.publicKey);
  });
});
