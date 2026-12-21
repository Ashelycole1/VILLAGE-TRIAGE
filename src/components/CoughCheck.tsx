import { Loader2, Mic, Play } from 'lucide-react';
import { useState } from 'react';
import { detectCoughs, synthCoughs, type CoughEvent } from '../core/coughDetector';
import type { CoughAnalysis } from '../core/types';
import { decodeTo16kMono, startRecording, STT_RATE } from '../lib/audio';

export function CoughCheck({ value, onResult }: { value?: CoughAnalysis; onResult: (a: CoughAnalysis) => void }) {
  const [state, setState] = useState<'idle' | 'rec' | 'busy'>('idle');
  const [events, setEvents] = useState<CoughEvent[]>([]);
  const [dur, setDur] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const analyse = (pcm: Float32Array) => {
    const { events, analysis } = detectCoughs(pcm, STT_RATE);
    setEvents(events);
    setDur(analysis.durationSec);
    onResult(analysis);
  };

  async function record() {
    setErr(null);
    try {
      const r = await startRecording();
      setState('rec');
      await new Promise((res) => setTimeout(res, 6000));
      const blob = await r.stop();
      setState('busy');
      analyse(await decodeTo16kMono(await blob.arrayBuffer()));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setState('idle');
    }
  }

  function demo(wet: boolean) {
    const pcm = synthCoughs({ count: wet ? 4 : 3, wet, seconds: 5, seed: Date.now() % 1000 });
    // Let the room hear it — judges like to hear the cough.
    const ctx = new AudioContext({ sampleRate: STT_RATE });
    const buf = ctx.createBuffer(1, pcm.length, STT_RATE);
    buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
    src.onended = () => void ctx.close();
    analyse(pcm);
  }

  return (
    <section className="card p-4 sm:p-5">
      <h2 className="text-lg font-bold">Listen to the cough</h2>
      <p className="text-sm text-slate-500">Hold the phone near the patient and ask them to cough. Skip if there is no cough.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={record} disabled={state !== 'idle'} className="btn-ghost">
          {state === 'rec' ? <><Loader2 className="size-4 animate-spin" /> Listening…</> : <><Mic className="size-4" /> Record cough</>}
        </button>
        <button onClick={() => demo(true)} className="btn-ghost"><Play className="size-4" /> Demo wet cough</button>
        <button onClick={() => demo(false)} className="btn-ghost"><Play className="size-4" /> Demo dry cough</button>
      </div>
      {err && <div className="mt-3 rounded-lg bg-red-tint px-3 py-2 text-sm text-red-800">{err}</div>}
      {value && (
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <Stat label="Coughs heard" value={String(value.coughEvents)} />
          <Stat label="Average length" value={`${value.meanBurstMs} ms`} />
          <Stat label="Sounds" value={value.coughType === 'NONE' ? 'None' : value.coughType === 'WET' ? 'Wet' : 'Dry'} />
          {dur > 0 && (
            <div className="col-span-3">
              <div className="relative h-6 rounded-md bg-slate-100 dark:bg-slate-800">
                {events.map((e, i) => (
                  <div
                    key={i}
                    className="absolute top-1 bottom-1 rounded bg-brand"
                    style={{ left: `${(e.startMs / 10 / dur)}%`, width: `${Math.max(0.8, (e.endMs - e.startMs) / 10 / dur)}%` }}
                  />
                ))}
              </div>
              <div className="mt-1 text-left text-[11px] text-slate-500">{dur}s recording. Checked on this phone, the sound is never uploaded.</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-2.5 dark:bg-slate-800/60">
      <div className="text-lg font-extrabold tabular-nums">{value}</div>
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
    </div>
  );
}
