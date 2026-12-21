// Connectivity: real navigator.onLine AND a demo "airplane mode" switch.
// Every network call in the app goes through api() so the switch is honoured everywhere.
import { useSyncExternalStore } from 'react';

const KEY = 'vt.simOffline';
let simOffline = localStorage.getItem(KEY) === '1';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
window.addEventListener('online', emit);
window.addEventListener('offline', emit);

export const isOnline = () => !simOffline && navigator.onLine;

export function setSimOffline(v: boolean) {
  simOffline = v;
  localStorage.setItem(KEY, v ? '1' : '0');
  emit();
}

export function subscribeNet(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useOnline() {
  return useSyncExternalStore(subscribeNet, isOnline);
}
export function useSimOffline() {
  return useSyncExternalStore(subscribeNet, () => simOffline);
}

export class OfflineError extends Error {
  constructor() {
    super('Offline — queued for sync');
  }
}

export async function api<T = any>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  if (!isOnline()) throw new OfflineError();
  const res = await fetch(path, {
    method: body === undefined ? init.method ?? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...init,
  });
  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text.slice(0, 200) };
  }
  if (!res.ok) throw new Error(data?.error || `${res.status} ${res.statusText}`);
  return data as T;
}
