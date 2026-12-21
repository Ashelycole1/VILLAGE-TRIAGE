// Edge cough screening: energy-envelope event detection plus a wet/dry proxy.
// Zero network, pure math over PCM samples (Web Audio decodes, we analyse).
// Wet proxy follows the spectral cues used in jibrilhemdi/Cough-Sound-Classification:
// wet coughs run longer and carry relatively more low-frequency energy.

import type { CoughAnalysis } from './types';

const FRAME_MS = 20;
const HOP_MS = 10;

function fftMag(frame: Float32Array): Float32Array {
  // Radix-2 real FFT magnitude (frame length must be a power of two).
  const n = frame.length;
  const re = Float32Array.from(frame);
  const im = new Float32Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const a = i + k, b = i + k + len / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
  }
  const mag = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

export interface CoughEvent {
  startMs: number;
  endMs: number;
  peakDb: number;
  lowRatio: number;
  zcr: number;
}

export function detectCoughs(samples: Float32Array, sampleRate: number): { events: CoughEvent[]; analysis: CoughAnalysis } {
  const frame = Math.round((sampleRate * FRAME_MS) / 1000);
  const hop = Math.round((sampleRate * HOP_MS) / 1000);
  const nFrames = Math.max(0, Math.floor((samples.length - frame) / hop) + 1);
  const db = new Float32Array(nFrames);
  const zcr = new Float32Array(nFrames);
  for (let f = 0; f < nFrames; f++) {
    let e = 0, z = 0;
    const o = f * hop;
    for (let i = 0; i < frame; i++) {
      const v = samples[o + i];
      e += v * v;
      if (i && (v >= 0) !== (samples[o + i - 1] >= 0)) z++;
    }
    db[f] = 10 * Math.log10(e / frame + 1e-10);
    zcr[f] = z / frame;
  }

  const sorted = Array.from(db).sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)] ?? -100;
  const thresh = Math.max(floor + 15, -42);

  // Segment frames above threshold, merging short gaps.
  const segs: [number, number][] = [];
  let start = -1, gap = 0;
  for (let f = 0; f < nFrames; f++) {
    if (db[f] > thresh) {
      if (start < 0) start = f;
      gap = 0;
    } else if (start >= 0 && ++gap > 6) {
      segs.push([start, f - gap]);
      start = -1;
      gap = 0;
    }
  }
  if (start >= 0) segs.push([start, nFrames - 1]);

  const fftN = 512;
  const events: CoughEvent[] = [];
  for (const [a, b] of segs) {
    const durMs = (b - a + 1) * HOP_MS + FRAME_MS - HOP_MS;
    if (durMs < 120 || durMs > 1200) continue;
    let peak = a;
    for (let f = a; f <= b; f++) if (db[f] > db[peak]) peak = f;
    // Explosive onset: peak within the first 40% / 150 ms of the burst.
    if ((peak - a) * HOP_MS > Math.max(150, durMs * 0.4)) continue;
    let zSum = 0;
    for (let f = a; f <= b; f++) zSum += zcr[f];
    const zMean = zSum / (b - a + 1);
    if (zMean < 0.03) continue; // voiced speech / hum, not broadband
    // Low-frequency share of energy over the burst.
    let low = 0, total = 0;
    const lowBin = Math.round((500 / sampleRate) * fftN);
    for (let f = a; f <= b; f += 2) {
      const o = f * hop;
      const buf = new Float32Array(fftN);
      for (let i = 0; i < fftN && o + i < samples.length; i++)
        buf[i] = samples[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftN - 1)));
      const mag = fftMag(buf);
      for (let i = 1; i < mag.length; i++) {
        const p = mag[i] * mag[i];
        total += p;
        if (i < lowBin) low += p;
      }
    }
    events.push({ startMs: a * HOP_MS, endMs: a * HOP_MS + durMs, peakDb: db[peak], lowRatio: total ? low / total : 0, zcr: zMean });
  }

  const meanBurstMs = events.length ? events.reduce((s, e) => s + (e.endMs - e.startMs), 0) / events.length : 0;
  const meanLow = events.length ? events.reduce((s, e) => s + e.lowRatio, 0) / events.length : 0;
  const z = (meanBurstMs - 380) / 120 + (meanLow - 0.3) * 8;
  const wetProbability = events.length ? 1 / (1 + Math.exp(-z)) : 0;

  return {
    events,
    analysis: {
      coughEvents: events.length,
      meanBurstMs: Math.round(meanBurstMs),
      wetProbability: Math.round(wetProbability * 100) / 100,
      coughType: events.length === 0 ? 'NONE' : wetProbability >= 0.5 ? 'WET' : 'DRY',
      durationSec: Math.round((samples.length / sampleRate) * 10) / 10,
    },
  };
}

// ---- Synthetic cough generator (tests + demo props) ----------------------------

export function synthCoughs(opts: { sampleRate?: number; count: number; wet: boolean; seconds?: number; seed?: number }): Float32Array {
  const sr = opts.sampleRate ?? 16000;
  const out = new Float32Array(Math.round(sr * (opts.seconds ?? 4)));
  let s = opts.seed ?? 3;
  const rand = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (let i = 0; i < out.length; i++) out[i] = rand() * 0.002; // room noise
  const spacing = out.length / (opts.count + 1);
  const dur = opts.wet ? 0.55 : 0.25;
  for (let c = 0; c < opts.count; c++) {
    const st = Math.round(spacing * (c + 1) - (dur * sr) / 2);
    let lp = 0;
    for (let i = 0; i < dur * sr; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.012) * Math.exp(-t / (opts.wet ? 0.22 : 0.07));
      const rattle = opts.wet ? 0.6 + 0.4 * Math.sin(2 * Math.PI * 28 * t) : 1;
      const n = rand();
      lp += (opts.wet ? 0.12 : 0.6) * (n - lp); // wet: darker, low-passed noise
      out[st + i] += 0.6 * env * rattle * lp * (opts.wet ? 2.2 : 1);
    }
  }
  return out;
}
