// Renders photo-like malaria RDT cassettes for the offline demo (no stock photos needed),
// and crops / annotates real photos for the analyzer.
import type { RdtAnalysis } from '../core/rdtVision';
import type { StripKind } from '../data/demoCases';

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LINES: Record<StripKind, { c: number; t: number }> = {
  positive: { c: 0.95, t: 0.85 },
  faint: { c: 0.95, t: 0.1 },
  negative: { c: 0.95, t: 0 },
  invalid: { c: 0, t: 0.6 },
};

/** A 900x360 cassette photo on a cloth table. Returns the image and the result-window crop. */
export function renderCassette(kind: StripKind): { url: string; crop: Crop; width: number; height: number } {
  const W = 900, H = 360;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  // table
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#6b5a48');
  bg.addColorStop(1, '#4e4033');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`;
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  // cassette body with shadow
  g.save();
  g.shadowColor = 'rgba(0,0,0,.45)';
  g.shadowBlur = 24;
  g.shadowOffsetY = 10;
  g.fillStyle = '#f4f3ef';
  roundRect(g, 70, 95, 760, 170, 26);
  g.fill();
  g.restore();
  const body = g.createLinearGradient(0, 95, 0, 265);
  body.addColorStop(0, '#fbfaf7');
  body.addColorStop(1, '#e6e4de');
  g.fillStyle = body;
  roundRect(g, 70, 95, 760, 170, 26);
  g.fill();
  // sample well
  g.fillStyle = '#d9d6cf';
  g.beginPath();
  g.arc(160, 180, 34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c9b7a8';
  g.beginPath();
  g.arc(160, 180, 22, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#555';
  g.font = '600 18px system-ui';
  g.fillText('S', 154, 130);
  // brand text
  g.fillStyle = '#1f6f6a';
  g.font = '700 20px system-ui';
  g.fillText('Malaria P.f Ag', 610, 128);
  // result window (membrane)
  const win: Crop = { x: 330, y: 158, w: 340, h: 46 };
  g.fillStyle = '#bdb9b1';
  roundRect(g, win.x - 6, win.y - 6, win.w + 12, win.h + 12, 8);
  g.fill();
  g.fillStyle = '#f3f0ec';
  g.fillRect(win.x, win.y, win.w, win.h);
  const { c, t } = LINES[kind];
  const line = (x: number, a: number) => {
    if (a <= 0) return;
    g.fillStyle = `rgba(${Math.round(244 - 70 * a)}, ${Math.round(241 - 150 * a)}, ${Math.round(238 - 90 * a)}, 1)`;
    g.fillRect(x, win.y, 9, win.h);
  };
  line(win.x + Math.round(win.w * 0.3), t);
  line(win.x + Math.round(win.w * 0.72), c);
  g.fillStyle = '#444';
  g.font = '700 18px system-ui';
  g.fillText('T', win.x + win.w * 0.3, win.y + win.h + 30);
  g.fillText('C', win.x + win.w * 0.72, win.y + win.h + 30);
  // light vignette for realism
  const vg = g.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 520);
  vg.addColorStop(0, 'rgba(255,255,255,0.06)');
  vg.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
  return { url: cv.toDataURL('image/jpeg', 0.92), crop: win, width: W, height: H };
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = url;
  });
}

/** Crop the result window out of the photo, downscaled to <= 480px wide for speed. */
export function cropPixels(img: HTMLImageElement, crop: Crop) {
  const scale = Math.min(1, 480 / crop.w);
  const w = Math.max(8, Math.round(crop.w * scale));
  const h = Math.max(4, Math.round(crop.h * scale));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  return { canvas: cv, image: g.getImageData(0, 0, w, h) };
}

/** Annotated crop: C/T markers and the chroma profile, as a PNG data URL. */
export function annotate(crop: HTMLCanvasElement, a: RdtAnalysis): string {
  const pad = 56;
  const cv = document.createElement('canvas');
  cv.width = crop.width;
  cv.height = crop.height + pad;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#0b1220';
  g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(crop, 0, 0);
  const mark = (x: number | null, label: string, color: string) => {
    if (x === null) return;
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.strokeRect(x - 7, 1, 14, crop.height - 2);
    g.fillStyle = color;
    g.font = '700 12px "IBM Plex Mono", monospace';
    g.fillText(label, x - 4, crop.height + 14);
  };
  mark(a.controlX, 'C', '#22d3ee');
  mark(a.testX, a.faintTestLine ? 'T?' : 'T', '#f472b6');
  const max = Math.max(10, ...a.profile);
  g.strokeStyle = '#5eead4';
  g.lineWidth = 1.5;
  g.beginPath();
  a.profile.forEach((v, x) => {
    const y = cv.height - 4 - (Math.max(0, v) / max) * (pad - 22);
    x ? g.lineTo(x, y) : g.moveTo(x, y);
  });
  g.stroke();
  return cv.toDataURL('image/png');
}
