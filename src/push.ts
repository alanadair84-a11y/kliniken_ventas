// Avisos en el teléfono (Web Push): activar, cambiar preferencias, probar y desactivar.
import { api } from './api';

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const b64ToBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

async function currentSub() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function pushStatus() {
  if (!pushSupported()) return { supported: false };
  const key = await api('GET', '/push/key').catch(() => ({ enabled: false }));
  const sub = await currentSub();
  let prefs = null;
  if (sub) prefs = await api('GET', `/push/subscription?endpoint=${encodeURIComponent(sub.endpoint)}`).catch(() => null);
  return { supported: true, serverEnabled: !!key.enabled, permission: Notification.permission, subscribed: !!(sub && prefs), ...(prefs || {}) };
}

export async function enablePush(scope: string, leadMinutes: number) {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('No diste permiso de notificaciones. Actívalo en los ajustes del teléfono para esta app.');
  const key = await api('GET', '/push/key');
  if (!key.enabled) throw new Error('El servidor todavía no tiene los avisos activados.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key.publicKey) });
  return api('POST', '/push/subscribe', { subscription: sub.toJSON(), scope, leadMinutes });
}

export async function disablePush() {
  const sub = await currentSub();
  if (!sub) return;
  await api('POST', '/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

export async function testPush() {
  const sub = await currentSub();
  if (!sub) throw new Error('Este teléfono no tiene avisos activados.');
  return api('POST', '/push/test', { endpoint: sub.endpoint });
}
