import { request } from './api';

export type PushTestResult = {
  service: string;
  ok: boolean;
  status?: number;
  reason?: string;
};

// Consultas de fondo: un 401 no debe tirar al usuario al login.
const quiet = { redirectOn401: false } as const;

export function getPushKeyApi() {
  return request<{ key: string | null }>('/push/key', { ...quiet, cache: 'no-store' });
}

export function subscribePushApi(sub: PushSubscriptionJSON) {
  return request<null>('/push/subscribe', {
    ...quiet,
    method: 'POST',
    body: JSON.stringify(sub),
  });
}

export function unsubscribePushApi(endpoint: string) {
  return request<null>('/push/unsubscribe', {
    ...quiet,
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  });
}

export function sendTestPushApi() {
  return request<{ enabled: boolean; results: PushTestResult[] }>('/push/test', {
    method: 'POST',
  });
}
