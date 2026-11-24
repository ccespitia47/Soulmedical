import { useEffect } from 'react';
import { getPushKeyApi, subscribePushApi } from '../services/pushApi';
import { getCurrentSubscription, sameServerKey, subscribeWithKey } from '../lib/pwa';

/**
 * Mantiene viva la suscripción sin molestar al usuario: una vez por sesión,
 * si ya dio permiso y hay suscripción, la renueva si las claves VAPID
 * cambiaron y la reenvía al servidor (pudo haberla borrado). A quien no
 * activó avisos no se le toca.
 */
export function usePushKeySync(loggedIn: boolean): void {
  useEffect(() => {
    if (!loggedIn) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    (async () => {
      const sub = await getCurrentSubscription();
      if (!sub) return;
      const { data } = await getPushKeyApi();
      if (!data?.key) return;
      const current = sameServerKey(sub, data.key) ? sub : await subscribeWithKey(data.key);
      await subscribePushApi(current.toJSON());
    })().catch((e) => console.warn('[push] no se pudo sincronizar la suscripción', e));
  }, [loggedIn]);
}
