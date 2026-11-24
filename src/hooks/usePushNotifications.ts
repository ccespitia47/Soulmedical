import { useCallback, useEffect, useState } from 'react';
import {
  getPushKeyApi,
  sendTestPushApi,
  subscribePushApi,
  unsubscribePushApi,
  type PushTestResult,
} from '../services/pushApi';
import { getCurrentSubscription, isIOS, isPushSupported, isStandalone, subscribeWithKey } from '../lib/pwa';

export type PushStatus =
  | 'loading'
  | 'needs-install' // iPhone/iPad en Safari: push solo con la app instalada
  | 'unsupported'
  | 'server-disabled' // backend sin claves VAPID
  | 'denied'
  | 'off'
  | 'on';

async function detectStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await getCurrentSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Estado y acciones del modal "Notificaciones" (activar, desactivar, prueba). */
export function usePushNotifications() {
  const [status, setStatus] = useState<PushStatus>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<PushTestResult[] | null>(null);

  useEffect(() => {
    let alive = true;
    detectStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);

  /** Debe llamarse directo desde el clic: Safari exige el gesto para pedir permiso. */
  const enable = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setStatus(perm === 'denied' ? 'denied' : 'off');
        return;
      }
      const { data, error: keyErr } = await getPushKeyApi();
      if (keyErr) throw new Error(keyErr);
      if (!data?.key) {
        setStatus('server-disabled');
        return;
      }
      const sub = await subscribeWithKey(data.key);
      const res = await subscribePushApi(sub.toJSON());
      if (res.error) throw new Error(res.error);
      setStatus('on');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron activar las notificaciones.');
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const sub = await getCurrentSubscription();
      if (sub) {
        await unsubscribePushApi(sub.endpoint);
        await sub.unsubscribe();
      }
      setTestResults(null);
      setStatus('off');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron desactivar.');
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTest = useCallback(async () => {
    setError(null);
    setBusy(true);
    const { data, error: err } = await sendTestPushApi();
    setBusy(false);
    if (err || !data) {
      setError(err ?? 'No se pudo enviar la prueba.');
      return;
    }
    if (!data.enabled) setStatus('server-disabled');
    setTestResults(data.results);
  }, []);

  return { status, busy, error, testResults, enable, disable, sendTest };
}
