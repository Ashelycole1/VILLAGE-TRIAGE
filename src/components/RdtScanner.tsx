import { ArrowLeftRight, Camera, CircleCheck, Cpu, Sparkles, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { analyzeStrip } from '../core/rdtVision';
import type { GeminiRdtVerification, RdtResult } from '../core/types';
import type { StripKind } from '../data/demoCases';
import { annotate, cropPixels, loadImage, renderCassette, type Crop } from '../lib/strips';

interface Props {
  value?: RdtResult;
  onResult: (r: RdtResult | undefined, cropDataUrl?: string) => void;
  demoRequest?: { kind: StripKind; n: number };
}

const OUTCOME_STYLE: Record<string, string> = {
  POSITIVE: 'bg-red text-white',
  NEGATIVE: 'bg-green text-white',
  INVALID: 'bg-yellow text-white',
  UNTESTED: 'bg-slate-400 text-white',
};

export function RdtScanner({ value, onResult, demoRequest }: Props) {
  const [photo, setPhoto] = useState<{ url: string; w: number; h: number } | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [side, setSide] = useState<'right' | 'left'>('right');
  const imgRef = useRef<HTMLImageElement | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function setImage(url: string, c?: Crop) {
    const im = await loadImage(url);
    imgRef.current = im;
    setPhoto({ url, w: im.naturalWidth, h: im.naturalHeight });
    // Default: a centred horizontal window, the usual cassette framing.
    setCrop(c ?? { x: im.naturalWidth * 0.3, y: im.naturalHeight * 0.42, w: im.naturalWidth * 0.4, h: im.naturalHeight * 0.14 });
  }

  function demo(kind: StripKind) {
    const r = renderCassette(kind);
    void setImage(r.url, r.crop);
  }

  useEffect(() => {
    if (demoRequest) demo(demoRequest.kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoRequest?.n]);

  // Re-read whenever the photo, crop or orientation changes.
  useEffect(() => {
    const im = imgRef.current;
    if (!im || !crop || crop.w < 10 || crop.h < 4) return;
    const { canvas, image } = cropPixels(im, crop);
    const a = analyzeStrip(image, { controlSide: side });
    const result: RdtResult = {
      outcome: a.outcome,
      controlPeakScore: a.controlPeakScore,
      testPeakScore: a.testPeakScore,
      confidence: a.confidence,
      qualityOk: a.qualityOk,
      qualityWarnings: a.qualityWarnings,
      faintTestLine: a.faintTestLine,
      annotatedCropDataUrl: annotate(canvas, a),
    };
    onResult(result, canvas.toDataURL('image/png'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.url, crop?.x, crop?.y, crop?.w, crop?.h, side]);

  // Drag to move, drag the corner handle to resize. Coordinates are image pixels.
  function startDrag(e: React.PointerEvent, mode: 'move' | 'resize') {
    if (!crop || !photo || !boxRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = boxRef.current.getBoundingClientRect();
    const k = photo.w / rect.width;
    const start = { x: e.clientX, y: e.clientY, c: { ...crop } };
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.x) * k;
      const dy = (ev.clientY - start.y) * k;
      if (mode === 'move')
        setCrop({ ...start.c, x: clamp(start.c.x + dx, 0, photo.w - start.c.w), y: clamp(start.c.y + dy, 0, photo.h - start.c.h) });
      else setCrop({ ...start.c, w: clamp(start.c.w + dx, 20, photo.w - start.c.x), h: clamp(start.c.h + dy, 8, photo.h - start.c.y) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Malaria test photo</h2>
          <p className="text-sm text-slate-500">After 15 minutes, take a photo of the test. Skip if no test was done.</p>
        </div>
        {value && <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${OUTCOME_STYLE[value.outcome]}`}>{value.outcome}</span>}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => fileRef.current?.click()} className="btn-primary py-3"><Camera className="size-5" /> Take photo</button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void setImage(URL.createObjectURL(f));
            e.target.value = '';
          }}
        />
        <span className="text-xs font-semibold text-slate-500">Examples:</span>
        {(['positive', 'faint', 'negative', 'invalid'] as StripKind[]).map((k) => (
          <button key={k} onClick={() => demo(k)} className="chip border-slate-300 capitalize hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            {k}
          </button>
        ))}
        {value && (
          <button onClick={() => (setPhoto(null), setCrop(null), (imgRef.current = null), onResult(undefined))} className="ml-auto text-xs font-semibold text-slate-500 hover:text-red">
            Clear
          </button>
        )}
      </div>

      {photo && crop && (
        <>
          <div ref={boxRef} className="relative mt-3 overflow-hidden rounded-xl bg-black touch-none select-none">
            <img src={photo.url} alt="RDT cassette" className="block w-full" draggable={false} />
            <div
              onPointerDown={(e) => startDrag(e, 'move')}
              className="absolute cursor-move border-2 border-cyan-300 shadow-[0_0_0_9999px_rgba(0,0,0,.45)]"
              style={{ left: `${(crop.x / photo.w) * 100}%`, top: `${(crop.y / photo.h) * 100}%`, width: `${(crop.w / photo.w) * 100}%`, height: `${(crop.h / photo.h) * 100}%` }}
            >
              <span className="absolute -top-6 left-0 rounded bg-cyan-300 px-1.5 text-[10px] font-bold text-ink">TEST WINDOW</span>
              <span onPointerDown={(e) => startDrag(e, 'resize')} className="absolute -right-2 -bottom-2 size-5 cursor-nwse-resize rounded-full border-2 border-white bg-cyan-400" />
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            Move the blue box over the test window.
            <button onClick={() => setSide(side === 'right' ? 'left' : 'right')} className="ml-auto inline-flex items-center gap-1 font-semibold text-brand hover:underline">
              <ArrowLeftRight className="size-3.5" /> C line on the {side}
            </button>
          </div>
        </>
      )}

      {value && (
        <div className={`mt-4 grid gap-3 ${value.geminiVerification ? 'sm:grid-cols-2' : ''}`}>
          <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <div className="eyebrow flex items-center gap-1"><Cpu className="size-3" /> Read on this phone</div>
            {value.annotatedCropDataUrl && <img src={value.annotatedCropDataUrl} alt="Annotated result window" className="mt-2 w-full rounded-md" />}
            <div className="mt-2 font-mono text-xs text-slate-600 dark:text-slate-300">
              C {value.controlPeakScore} · T {value.testPeakScore} · conf {Math.round(value.confidence * 100)}%
            </div>
            {value.qualityWarnings.map((w) => (
              <div key={w} className="mt-1.5 flex items-center gap-1.5 rounded-md bg-yellow-tint px-2 py-1 text-xs font-semibold text-amber-900"><TriangleAlert className="size-3.5 shrink-0" /> {w}</div>
            ))}
            {value.qualityOk && !value.qualityWarnings.length && <div className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-green"><CircleCheck className="size-3.5" /> Photo is clear</div>}
          </div>
          {value.geminiVerification && <GeminiVisionCard v={value.geminiVerification} />}
        </div>
      )}
    </section>
  );
}

export function GeminiVisionCard({ v }: { v?: GeminiRdtVerification }) {
  if (!v)
    return (
      <div className="rounded-xl border border-dashed border-gem/40 p-3">
        <div className="eyebrow flex items-center gap-1 text-gem!"><Sparkles className="size-3" /> Gemini second opinion</div>
        <p className="mt-2 text-sm text-slate-500">Gemini will double-check this photo when the phone has signal.</p>
      </div>
    );
  const tone =
    v.agreement === 'AGREE' ? 'border-gem/40 bg-gem-tint text-indigo-950' : 'border-yellow/50 bg-yellow-tint text-amber-950';
  return (
    <div className={`slide-in rounded-xl border p-3 ${tone}`}>
      <div className="eyebrow flex items-center gap-1 text-gem!"><Sparkles className="size-3" /> Gemini second opinion</div>
      <div className="mt-1.5 text-base font-extrabold">
        {v.agreement === 'AGREE' ? `Agrees: ${titleCase(v.observedOutcome)}` : v.agreement === 'DISAGREE' ? `Disagrees: reads ${titleCase(v.observedOutcome)}` : 'Not sure: please recheck'}
      </div>
      <p className="mt-1 text-sm">{v.note}</p>
      <p className="mt-1.5 text-xs opacity-80">Bands: {v.observedBands}</p>
      {v.imageQuality && <p className="text-xs opacity-80">Image: {v.imageQuality}</p>}
    </div>
  );
}

const titleCase = (s?: string) => (s ? s[0] + s.slice(1).toLowerCase() : '');
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
