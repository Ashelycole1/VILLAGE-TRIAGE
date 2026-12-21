import { Cpu, Languages, Mic, Play, Sparkles, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { blobToBase64, decodeTo16kMono, encodeWav, startRecording, type Recording } from '../lib/audio';
import { api, isOnline } from '../lib/net';
import { preloadWhisper, transcribe, useWhisperStatus } from '../lib/whisper';
import { NURSE_NOTE_AUDIO, QUICK_CASES, type QuickCase } from '../data/demoCases';

interface Props {
  value: string;
  onChange: (text: string, source: 'WHISPER_TINY' | 'MANUAL') => void;
  onQuickCase: (c: QuickCase) => void;
}

export function VoiceCapture({ value, onChange, onQuickCase }: Props) {
  const whisper = useWhisperStatus();
  const [rec, setRec] = useState<Recording | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [secs, setSecs] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [lang, setLang] = useState(() => localStorage.getItem('vt.noteLang') ?? 'English');
  const [translated, setTranslated] = useState<string | null>(null);

  useEffect(() => {
    if (!rec) return;
    const t0 = Date.now();
    const id = setInterval(() => {
      setLevel(rec.level());
      setSecs(Math.floor((Date.now() - t0) / 1000));
    }, 80);
    return () => clearInterval(id);
  }, [rec]);

  async function run(buf: ArrayBuffer) {
    setErr(null);
    setTranslated(null);
    // Local languages go to Gemini (needs signal); English runs fully on the phone.
    if (lang !== 'English') {
      if (!isOnline()) {
        setErr(`${lang} needs signal for Gemini. Switch to English to work offline, or type the note.`);
        return;
      }
      setBusy(`Gemini is listening in ${lang} and translating…`);
      try {
        const pcm = await decodeTo16kMono(buf);
        const r = await api<any>('/api/gemini/transcribe', { audioBase64: await blobToBase64(encodeWav(pcm)), mimeType: 'audio/wav', languageHint: lang });
        setTranslated(`${r.detectedLanguage}: “${r.originalTranscript}”`);
        onChange(r.englishTranscript, 'WHISPER_TINY');
      } catch (e: any) {
        setErr(e.message);
      } finally {
        setBusy(null);
      }
      return;
    }
    setBusy('Turning speech into text on this phone…');
    try {
      const pcm = await decodeTo16kMono(buf);
      const { text, ms } = await transcribe(pcm);
      setLastMs(ms);
      onChange(text, 'WHISPER_TINY');
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function toggleRecord() {
    if (rec) {
      const blob = await rec.stop();
      setRec(null);
      setLevel(0);
      await run(await blob.arrayBuffer());
      return;
    }
    try {
      preloadWhisper();
      setRec(await startRecording());
    } catch (e: any) {
      setErr(`Microphone: ${e.message}`);
    }
  }

  async function demoNote() {
    preloadWhisper();
    const buf = await (await fetch(NURSE_NOTE_AUDIO)).arrayBuffer();
    if (audioRef.current) {
      audioRef.current.src = NURSE_NOTE_AUDIO;
      void audioRef.current.play().catch(() => {});
    }
    await run(buf);
  }

  const ready = whisper.state === 'ready';
  return (
    <section className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
                    <h2 className="text-lg font-bold">Tell us about the patient</h2>
          <p className="text-sm text-slate-500">Press record and speak: age, fever, cough, how they look.</p>
        </div>
        <WhisperBadge status={whisper} lastMs={lastMs} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          onClick={toggleRecord}
          disabled={!!busy}
          className={`btn min-w-40 py-3.5 text-base text-white ${rec ? 'bg-red pulse-red' : 'bg-ink hover:bg-slate-800 dark:bg-slate-100 dark:text-ink'}`}
        >
          {rec ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}
          {rec ? `Stop  ${secs}s` : 'Record'}
        </button>
        <button onClick={demoNote} disabled={!!busy || !!rec} className="btn-ghost">
          <Play className="size-4" /> Demo nurse note
        </button>
        <label className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-2 dark:border-slate-700">
          <Languages className="size-4 text-slate-500" />
          <select
            className="bg-transparent py-2 text-sm font-semibold outline-none"
            value={lang}
            onChange={(e) => (setLang(e.target.value), localStorage.setItem('vt.noteLang', e.target.value))}
            aria-label="Language you speak"
          >
            {['English', 'Luganda', 'Swahili', 'Runyankole', 'Acholi', 'Lusoga', 'Kinyarwanda'].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <select
          className="input w-auto"
          value=""
          onChange={(e) => {
            const c = QUICK_CASES[Number(e.target.value)];
            if (c) onQuickCase(c);
          }}
          aria-label="Load a typed demo case"
        >
          <option value="">Example patients…</option>
          {QUICK_CASES.map((c, i) => (
            <option key={c.label} value={i}>
              {c.label}
            </option>
          ))}
        </select>
        {!ready && whisper.state !== 'loading' && (
          <button onClick={preloadWhisper} className="text-xs font-semibold text-brand underline-offset-2 hover:underline">
            Download speech model for offline use
          </button>
        )}
      </div>

      {rec && (
        <div className="mt-3 flex h-8 items-end gap-[3px]" aria-hidden>
          {Array.from({ length: 32 }, (_, i) => (
            <div key={i} className="w-1.5 rounded-sm bg-red/80 transition-all" style={{ height: `${Math.max(8, Math.min(100, level * 140 * (0.5 + Math.abs(Math.sin(i * 1.7 + secs)))))}%` }} />
          ))}
        </div>
      )}
      <audio ref={audioRef} className="hidden" />

      {busy && <div className="shimmer mt-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200">{busy}</div>}
      {err && <div className="mt-3 rounded-lg bg-red-tint px-3 py-2 text-sm text-red-800">{err}</div>}
      {translated && (
        <div className="mt-3 flex gap-2 rounded-lg bg-gem-tint px-3 py-2 text-sm text-indigo-950">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-gem" />
          <span>
            Translated by Gemini from {translated}
          </span>
        </div>
      )}

      <label className="mt-3 block">
        <span className="sr-only">Transcript</span>
        <textarea
          className="input min-h-28 font-mono text-[13px] leading-relaxed"
          placeholder="Your words appear here. You can also type."
          value={value}
          onChange={(e) => onChange(e.target.value, 'MANUAL')}
        />
      </label>
    </section>
  );
}

function WhisperBadge({ status, lastMs }: { status: ReturnType<typeof useWhisperStatus>; lastMs: number | null }) {
  const base = 'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold';
  if (status.state === 'loading')
    return <span className={`${base} border-brand/30 bg-brand-tint text-brand`}>Downloading speech model {Math.round(status.progress)}%</span>;
  if (status.state === 'ready')
    return (
      <span className={`${base} border-brand/30 bg-brand-tint text-brand`} title="Runs fully on this device">
        <Cpu className="size-3.5" /> Speech on phone · {status.device}
        {lastMs ? ` · ${(lastMs / 1000).toFixed(1)}s` : ''}
      </span>
    );
  if (status.state === 'error') return <span className={`${base} border-red/30 bg-red-tint text-red-800`} title={status.error}>Speech model failed</span>;
  return <span className={`${base} border-slate-200 text-slate-500 dark:border-slate-700`}>Speech on phone</span>;
}
