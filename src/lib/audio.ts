// Mic capture, decode-to-16 kHz mono (what Whisper and the cough detector want), WAV encode.

export const STT_RATE = 16000;

export async function decodeTo16kMono(buf: ArrayBuffer): Promise<Float32Array> {
  const tmp = new AudioContext();
  const decoded = await tmp.decodeAudioData(buf.slice(0));
  await tmp.close();
  const frames = Math.ceil(decoded.duration * STT_RATE);
  const off = new OfflineAudioContext(1, Math.max(1, frames), STT_RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return out.getChannelData(0).slice();
}

export function encodeWav(samples: Float32Array, rate = STT_RATE): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}

export interface Recording {
  stop: () => Promise<Blob>;
  cancel: () => void;
  level: () => number; // 0..1 live input level for the meter
}

export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, channelCount: 1 } });
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const ctx = new AudioContext();
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize);
  rec.start(250);
  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
  return {
    level: () => {
      an.getByteTimeDomainData(buf);
      let m = 0;
      for (const x of buf) m = Math.max(m, Math.abs(x - 128));
      return m / 128;
    },
    cancel: () => {
      rec.stop();
      cleanup();
    },
    stop: () =>
      new Promise((res) => {
        rec.onstop = () => {
          cleanup();
          res(new Blob(chunks, { type: rec.mimeType }));
        };
        rec.stop();
      }),
  };
}
