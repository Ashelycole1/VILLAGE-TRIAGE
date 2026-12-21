// Gemini health pill state (polls the server proxy; the key never reaches the browser).
import { useEffect, useSyncExternalStore } from 'react';
import { api, isOnline, subscribeNet } from './net';

export interface GeminiHealth {
  ok: boolean;
  configured: boolean;
  model: string;
  latencyMs?: number;
  error?: string;
  checking?: boolean;
}

let health: GeminiHealth | null = null;
const subs = new Set<() => void>();
const set = (h: GeminiHealth | null) => {
  health = h;
  subs.forEach((f) => f());
};

export async function checkGemini(force = false) {
  if (!isOnline()) return;
  set({ ...(health ?? { ok: false, configured: false, model: '' }), checking: true });
  try {
    set(await api<GeminiHealth>(`/api/health/gemini${force ? '?force=1' : ''}`));
  } catch (e: any) {
    set({ ok: false, configured: false, model: '', error: e.message });
  }
}

subscribeNet(() => isOnline() && void checkGemini());

export function useGeminiHealth() {
  useEffect(() => {
    if (!health) void checkGemini();
    const t = setInterval(() => checkGemini(), 120_000);
    return () => clearInterval(t);
  }, []);
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => health);
}
