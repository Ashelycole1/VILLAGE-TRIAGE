// Main-thread handle for the Whisper Tiny worker, with a tiny observable status.
import { useSyncExternalStore } from 'react';

export type WhisperStatus =
  | { state: 'idle' }
  | { state: 'loading'; progress: number }
  | { state: 'ready'; device: string }
  | { state: 'error'; error: string };

let status: WhisperStatus = { state: 'idle' };
const subs = new Set<() => void>();
const set = (s: WhisperStatus) => {
  status = s;
  subs.forEach((f) => f());
};

let worker: Worker | null = null;
const pending = new Map<number, { res: (v: { text: string; ms: number }) => void; rej: (e: Error) => void }>();
const fileProgress = new Map<string, number>();
let seq = 0;

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/whisperWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') {
      fileProgress.set(m.file, m.progress);
      const vals = [...fileProgress.values()];
      set({ state: 'loading', progress: vals.reduce((a, b) => a + b, 0) / vals.length });
    } else if (m.type === 'ready') set({ state: 'ready', device: m.device });
    else if (m.type === 'result') {
      pending.get(m.id)?.res({ text: m.text, ms: m.ms });
      pending.delete(m.id);
    } else if (m.type === 'error') {
      if (m.id !== undefined && pending.has(m.id)) {
        pending.get(m.id)!.rej(new Error(m.error));
        pending.delete(m.id);
      }
      if (status.state !== 'ready') set({ state: 'error', error: m.error });
    }
  };
  return worker;
}

export function preloadWhisper() {
  if (status.state === 'idle' || status.state === 'error') {
    set({ state: 'loading', progress: 0 });
    getWorker().postMessage({ type: 'load' });
  }
}

export function transcribe(audio16k: Float32Array): Promise<{ text: string; ms: number }> {
  if (status.state === 'idle') set({ state: 'loading', progress: 0 });
  const id = ++seq;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    getWorker().postMessage({ type: 'transcribe', id, audio: audio16k });
  });
}

export function useWhisperStatus() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => status,
  );
}
