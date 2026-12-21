// Offline malaria RDT line reader, after cjpark87/rdt-scan:
// quality gate (luminance + Laplacian blur) -> chroma profile across the
// result window -> control (C) and test (T) peaks -> outcome.
// Pure functions over RGBA pixels, so it runs in tests, workers and canvas alike.

import type { RdtOutcome } from './types';

export interface Rgba {
  data: Uint8ClampedArray | Uint8Array | number[];
  width: number;
  height: number;
}

export interface RdtAnalysis {
  outcome: RdtOutcome;
  controlPeakScore: number;
  testPeakScore: number;
  controlX: number | null; // column of the C peak, in input pixels
  testX: number | null;
  faintTestLine: boolean;
  confidence: number;
  qualityOk: boolean;
  qualityWarnings: string[];
  meanLuminance: number;
  blurVariance: number;
  profile: number[]; // baseline-subtracted chroma profile, for plotting
}

export interface RdtOptions {
  /** Which end of the window holds the control line. Default: right. */
  controlSide?: 'left' | 'right';
}

// Tuned on synthetic + photographed SD Bioline style strips.
const T = {
  darkLum: 55,
  brightLum: 240,
  glareFrac: 0.25,
  blurVar: 12,
  lineScore: 6,
  lineHeight: 10,
  faintScore: 3,
  faintHeight: 4,
};

const lumOf = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

export function analyzeStrip(img: Rgba, opts: RdtOptions = {}): RdtAnalysis {
  const { data, width: w, height: h } = img;
  const warnings: string[] = [];

  // ---- Quality gate -----------------------------------------------------------
  const gray = new Float32Array(w * h);
  let sum = 0;
  let glare = 0;
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    const l = lumOf(data[p], data[p + 1], data[p + 2]);
    gray[i] = l;
    sum += l;
    if (l > 250) glare++;
  }
  const meanLuminance = sum / (w * h);
  let lapSum = 0;
  let lapSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = gray[i - 1] + gray[i + 1] + gray[i - w] + gray[i + w] - 4 * gray[i];
      lapSum += v;
      lapSq += v * v;
      n++;
    }
  const blurVariance = n ? lapSq / n - (lapSum / n) ** 2 : 0;
  if (meanLuminance < T.darkLum) warnings.push('Too dark — move to better light');
  if (meanLuminance > T.brightLum) warnings.push('Over-exposed — avoid direct sun');
  if (glare / (w * h) > T.glareFrac) warnings.push('Glare on result window — tilt the cassette');
  if (blurVariance < T.blurVar) warnings.push('Image looks blurry — hold steady and refocus');

  // ---- Chroma profile across the window (lines are vertical bands) -------------
  const y0 = Math.floor(h * 0.2);
  const y1 = Math.max(y0 + 1, Math.ceil(h * 0.8));
  const raw = new Array<number>(w).fill(0);
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = y0; y < y1; y++) {
      const p = (y * w + x) * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      // Colloidal gold lines are pink/purple: red and blue stay up while green drops.
      s += Math.max(0, r - g) + 0.5 * Math.max(0, b - g);
    }
    raw[x] = s / (y1 - y0);
  }
  const k = Math.max(1, Math.round(w / 120));
  const smooth = raw.map((_, x) => {
    let s = 0, c = 0;
    for (let d = -k; d <= k; d++) if (raw[x + d] !== undefined) (s += raw[x + d]), c++;
    return s / c;
  });
  const sorted = [...smooth].sort((a, b) => a - b);
  const baseline = sorted[Math.floor(sorted.length * 0.3)] ?? 0;
  const profile = smooth.map((v) => v - baseline);
  const below = profile.filter((v) => v <= sorted[Math.floor(sorted.length * 0.6)] - baseline);
  const noise = Math.max(1.5, Math.sqrt(below.reduce((a, v) => a + v * v, 0) / Math.max(1, below.length)));

  // ---- Peaks: one per half of the window ---------------------------------------
  const margin = Math.floor(w * 0.04);
  const mid = Math.floor(w / 2);
  const peakIn = (a: number, b: number) => {
    let best = -Infinity, at = a;
    for (let x = a; x < b; x++) if (profile[x] > best) (best = profile[x]), (at = x);
    return { height: Math.max(0, best), x: at, score: Math.max(0, best) / noise };
  };
  const right = peakIn(mid, w - margin);
  const left = peakIn(margin, mid);
  const [c, t] = (opts.controlSide ?? 'right') === 'right' ? [right, left] : [left, right];

  const cPresent = c.score >= T.lineScore && c.height >= T.lineHeight;
  const tStrong = t.score >= T.lineScore && t.height >= T.lineHeight;
  const tFaint = !tStrong && t.score >= T.faintScore && t.height >= T.faintHeight;

  let outcome: RdtOutcome;
  let confidence: number;
  if (!cPresent) {
    outcome = 'INVALID';
    confidence = clamp01(1 - c.score / T.lineScore);
  } else if (tStrong || tFaint) {
    outcome = 'POSITIVE';
    confidence = tStrong ? clamp01(0.75 + (t.score - T.lineScore) / 40) : 0.55;
  } else {
    outcome = 'NEGATIVE';
    confidence = clamp01(0.95 - t.score / (T.faintScore * 2));
  }
  if (tFaint) warnings.push('Faint test line — read again at 20 min or repeat');
  const qualityOk = !warnings.some((w) => !w.startsWith('Faint'));
  if (!qualityOk) confidence *= 0.7;

  return {
    outcome,
    controlPeakScore: round1(c.score),
    testPeakScore: round1(t.score),
    controlX: cPresent ? c.x : null,
    testX: tStrong || tFaint ? t.x : null,
    faintTestLine: tFaint,
    confidence: round2(confidence),
    qualityOk,
    qualityWarnings: warnings,
    meanLuminance: Math.round(meanLuminance),
    blurVariance: round1(blurVariance),
    profile,
  };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;

// ---- Synthetic strip renderer (tests + offline demo props) ---------------------

export interface SyntheticStrip {
  control: number; // 0..1 line intensity
  test: number;
  width?: number;
  height?: number;
  noise?: number;
  blur?: boolean;
  brightness?: number; // multiplies the membrane colour
  seed?: number;
}

/** Draws a result-window crop: off-white membrane, purple C line on the right, T on the left. */
export function renderSyntheticStrip(o: SyntheticStrip): Rgba {
  const w = o.width ?? 240;
  const h = o.height ?? 60;
  const data = new Uint8ClampedArray(w * h * 4);
  let s = o.seed ?? 7;
  const rand = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  const bright = o.brightness ?? 1;
  const lines = [
    { x: Math.round(w * 0.72), a: o.control },
    { x: Math.round(w * 0.32), a: o.test },
  ];
  const lineW = Math.max(3, Math.round(w / 48));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 244, g = 241, b = 238;
      for (const l of lines) {
        const d = Math.abs(x - l.x);
        const edge = o.blur ? Math.exp(-(d * d) / (2 * (lineW * 2) ** 2)) : d <= lineW / 2 ? 1 : 0;
        const a = l.a * edge;
        r -= a * 70; g -= a * 150; b -= a * 90;
      }
      const nz = (o.noise ?? 4) * rand() * 2;
      const p = (y * w + x) * 4;
      data[p] = (r + nz) * bright;
      data[p + 1] = (g + nz) * bright;
      data[p + 2] = (b + nz) * bright;
      data[p + 3] = 255;
    }
  return { data, width: w, height: h };
}
