/// <reference lib="webworker" />
// Whisper Tiny (English, quantized ONNX) in a Web Worker via Transformers.js.
// Weights download once (~40 MB) and are cached by the browser + service worker,
// so later transcriptions run fully offline on the device.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

env.allowLocalModels = false;

const MODEL = 'Xenova/whisper-tiny.en';
let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

function load(): Promise<AutomaticSpeechRecognitionPipeline> {
  asr ??= (async () => {
    const hasGpu = 'gpu' in navigator && !!(await (navigator as any).gpu?.requestAdapter?.().catch(() => null));
    const opts: any = {
      device: hasGpu ? 'webgpu' : 'wasm',
      dtype: hasGpu ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
      progress_callback: (p: any) => {
        if (p.status === 'progress') postMessage({ type: 'progress', file: p.file, progress: p.progress ?? 0 });
      },
    };
    try {
      const pipe = (await pipeline('automatic-speech-recognition', MODEL, opts)) as AutomaticSpeechRecognitionPipeline;
      postMessage({ type: 'ready', device: opts.device });
      return pipe;
    } catch (e) {
      if (opts.device === 'wasm') throw e;
      const pipe = (await pipeline('automatic-speech-recognition', MODEL, { ...opts, device: 'wasm', dtype: 'q8' })) as AutomaticSpeechRecognitionPipeline;
      postMessage({ type: 'ready', device: 'wasm' });
      return pipe;
    }
  })();
  asr.catch(() => (asr = null));
  return asr;
}

self.onmessage = async (e: MessageEvent) => {
  const { type, id, audio } = e.data;
  try {
    if (type === 'load') {
      await load();
      return;
    }
    if (type === 'transcribe') {
      const pipe = await load();
      const t0 = performance.now();
      const out: any = await pipe(audio as Float32Array, { chunk_length_s: 30, stride_length_s: 5 });
      const text = (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text).trim();
      postMessage({ type: 'result', id, text, ms: Math.round(performance.now() - t0) });
    }
  } catch (err: any) {
    postMessage({ type: 'error', id, error: String(err?.message ?? err) });
  }
};
