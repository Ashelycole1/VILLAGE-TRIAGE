import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Clock, FileText, Loader2, MessagesSquare, Mic, Pause, Pencil, Play, Printer, ShieldCheck, Sparkles, Square, TriangleAlert, Undo2, Volume2, X } from 'lucide-react';
import { useSpeech } from '../lib/speak';
import { useEffect, useRef, useState } from 'react';
import { db, uuid } from '../core/db';
import { CLINICIAN_DISCLAIMER, type HospitalConsultation, type PrescriptionSuggestion } from '../core/types';
import { CONSULT_AUDIO, CONSULT_SCRIPT } from '../data/demoCases';
import { blobToBase64, decodeTo16kMono, encodeWav, startRecording, type Recording } from '../lib/audio';
import { isOnline, OfflineError, useOnline } from '../lib/net';
import { runConsult } from '../lib/sync';
import { transcribe } from '../lib/whisper';
import { LEVEL_UI } from './ReferralSlipCard';
import type { HubRecord } from './SmsHubView';

export interface LinkedReferral {
  caseCode: string;
  level: 'RED' | 'YELLOW' | 'GREEN';
  summary: string;
  brief?: string;
}

export function referralFromHub(r: HubRecord): LinkedReferral | null {
  if (!r.decoded) return null;
  return { caseCode: r.decoded.caseCode, level: r.decoded.level, summary: r.summary ?? r.payload, brief: r.enrichment?.handoffBrief };
}

const LANGS = ['English', 'Luganda', 'Swahili', 'Runyankole', 'Acholi', 'Lusoga', 'Kinyarwanda', 'Amharic', 'Hausa', 'French'];
type Tab = 'soap' | 'ddx' | 'rx' | 'summary';

export function HospitalCopilotView({ linked, clearLinked }: { linked: LinkedReferral | null; clearLinked: () => void }) {
  const online = useOnline();
  const [consultId, setConsultId] = useState<string | null>(() => localStorage.getItem('vt.consult'));
  const consult = useLiveQuery(() => (consultId ? db.consultations.get(consultId) : undefined), [consultId]);
  const history = useLiveQuery(() => db.consultations.orderBy('createdAt').reverse().limit(8).toArray(), [], []);

  const [transcript, setTranscript] = useState('');
  const [audio, setAudio] = useState<{ base64: string; seconds: number; url: string } | null>(null);
  const [lang, setLang] = useState('Luganda');
  const [rec, setRec] = useState<Recording | null>(null);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('soap');
  const audioEl = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (consultId) localStorage.setItem('vt.consult', consultId);
  }, [consultId]);

  useEffect(() => {
    if (!rec) return;
    const t0 = Date.now();
    const id = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 250);
    return () => clearInterval(id);
  }, [rec]);

  async function takeAudio(buf: ArrayBuffer) {
    const pcm = await decodeTo16kMono(buf);
    const wav = encodeWav(pcm);
    setAudio({ base64: await blobToBase64(wav), seconds: Math.round(pcm.length / 16000), url: URL.createObjectURL(wav) });
    return pcm;
  }

  async function toggleRecord() {
    setErr(null);
    if (rec) {
      const blob = await rec.stop();
      setRec(null);
      setBusy('Preparing encounter audio…');
      try {
        const pcm = await takeAudio(await blob.arrayBuffer());
        // A rough on-device transcript so the doctor sees words immediately, even offline.
        setBusy('Rough transcript with Whisper Tiny (on-device)…');
        const { text } = await transcribe(pcm);
        setTranscript((t) => (t ? `${t}\n` : '') + text);
      } catch (e: any) {
        setErr(e.message);
      } finally {
        setBusy(null);
      }
      return;
    }
    try {
      setRec(await startRecording());
    } catch (e: any) {
      setErr(`Microphone: ${e.message}`);
    }
  }

  async function loadDemo() {
    setErr(null);
    setBusy('Loading demo encounter…');
    try {
      await takeAudio(await (await fetch(CONSULT_AUDIO)).arrayBuffer());
      setTranscript(CONSULT_SCRIPT);
    } finally {
      setBusy(null);
    }
  }

  async function generate() {
    setErr(null);
    if (!transcript.trim() && !audio) return setErr('Record the encounter or paste a transcript first.');
    const c: HospitalConsultation = {
      id: uuid(),
      createdAt: new Date().toISOString(),
      linkedCaseId: linked?.caseCode,
      linkedReferral: linked ? `${linked.summary}${linked.brief ? ` Handoff: ${linked.brief}` : ''}` : undefined,
      rawTranscript: transcript.trim(),
      audioWavBase64: audio?.base64,
      patientLanguage: lang,
      geminiStatus: 'PENDING',
      disclaimer: CLINICIAN_DISCLAIMER,
    };
    await db.consultations.put(c);
    setConsultId(c.id);
    setTab('soap');
    if (!isOnline()) return; // stays PENDING; sync engine sends it when signal returns
    try {
      await runConsult(c);
    } catch (e: any) {
      if (!(e instanceof OfflineError)) setErr(e.message);
    }
  }

  function newEncounter() {
    setConsultId(null);
    localStorage.removeItem('vt.consult');
    setTranscript('');
    setAudio(null);
    setErr(null);
    clearLinked();
  }

  const done = consult?.geminiStatus === 'DONE';
  const pending = consult?.geminiStatus === 'PENDING';

  return (
    <div className="mx-auto max-w-7xl px-4 py-5">
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" role="note">
        <ShieldCheck className="mt-0.5 size-5 shrink-0" />
        <p>
          <b>Draft for the doctor.</b> <span className="hidden sm:inline">{CLINICIAN_DISCLAIMER}</span>
          <span className="sm:hidden">You approve every line. Check allergies, weight and pregnancy first.</span>
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* ---------- Left: encounter ---------- */}
        <div className="space-y-4">
          {linked && (
            <div className={`card overflow-hidden`}>
              <div className={`flex items-center gap-2 px-4 py-2 text-sm font-bold text-white ${LEVEL_UI[linked.level].solid}`}>
                {(() => { const I = LEVEL_UI[linked.level].Icon; return <I className="size-4" />; })()} Referred by health worker · CASE {linked.caseCode}
                <button onClick={clearLinked} className="ml-auto text-xs opacity-80 hover:opacity-100">
                  Unlink
                </button>
              </div>
              <div className="space-y-1.5 px-4 py-3 text-sm">
                <p>{linked.summary}</p>
                {linked.brief && <p className="flex gap-1.5 text-slate-600 dark:text-slate-300"><Sparkles className="mt-0.5 size-4 shrink-0 text-gem" /> {linked.brief}</p>}
              </div>
            </div>
          )}

          <section className="card p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="eyebrow">Consultation</div>
                <h2 className="mt-0.5 text-lg font-bold">Talk to your patient. Gemini writes the notes.</h2>
              </div>
              {consult && (
                <button onClick={newEncounter} className="text-xs font-semibold text-brand hover:underline">
                  + New encounter
                </button>
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button onClick={toggleRecord} disabled={!!busy} className={`btn min-w-40 text-white ${rec ? 'bg-red pulse-red' : 'bg-ink dark:bg-slate-100 dark:text-ink'}`}>
                {rec ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}
                {rec ? `Stop · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : 'Record consultation'}
              </button>
              <button onClick={loadDemo} disabled={!!busy || !!rec} className="btn-ghost">
                <Play className="size-4" /> Demo consultation
              </button>
              <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-slate-500">
                Patient language
                <select className="input w-auto py-1.5" value={lang} onChange={(e) => setLang(e.target.value)}>
                  {LANGS.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
            </div>
            {audio && (
              <div className="mt-3 flex items-center gap-3 rounded-xl bg-slate-50 p-2 dark:bg-slate-800/60">
                <audio ref={audioEl} src={audio.url} controls className="h-9 flex-1" />
                <span className="shrink-0 pr-2 text-xs font-semibold text-slate-500">{audio.seconds}s · sent to Gemini as audio</span>
              </div>
            )}
            {busy && <div className="shimmer mt-3 rounded-lg px-3 py-2 text-sm font-medium">{busy}</div>}
            <textarea
              className="input mt-3 min-h-40 font-mono text-[13px] leading-relaxed"
              placeholder="Rough transcript (optional when audio is attached) — Gemini diarizes from the audio itself."
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
            />
            {err && <div className="mt-3 rounded-lg bg-red-tint px-3 py-2 text-sm text-red-800">{err}</div>}
            <button onClick={generate} disabled={!!busy || !!rec || (pending && online)} className="btn-gem mt-3 w-full py-3.5 text-base">
              {pending && online ? (
                <><Loader2 className="size-5 animate-spin" /> Gemini is writing the note</>
              ) : online ? (
                <><Sparkles className="size-5" /> Write my notes with Gemini</>
              ) : (
                <><Clock className="size-5" /> Save. Gemini writes it when online</>
              )}
            </button>
          </section>

          <ConversationDoc consult={consult} />
          {history.length > 1 && (
            <div className="card p-4">
              <div className="eyebrow">Recent encounters</div>
              <ul className="mt-2 space-y-1">
                {history.map((h) => (
                  <li key={h.id}>
                    <button onClick={() => setConsultId(h.id)} className={`w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800 ${h.id === consultId ? 'bg-slate-100 font-semibold dark:bg-slate-800' : ''}`}>
                      {new Date(h.createdAt).toLocaleString()} {h.linkedCaseId ? `· case ${h.linkedCaseId}` : ''} · <span className="text-slate-500">{h.geminiStatus.toLowerCase()}</span>
                      {h.signedOffAt ? ' · signed' : ''}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* ---------- Right: Gemini output ---------- */}
        <section className="card flex min-h-[320px] flex-col overflow-hidden lg:min-h-[560px] lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div>
              <div className="eyebrow flex items-center gap-1 text-gem!"><Sparkles className="size-3" /> Gemini notes</div>
              <div className="text-xs text-slate-500">{consult?.geminiModelUsed ?? 'gemini'}{consult?.geminiLatencyMs ? ` · ${(consult.geminiLatencyMs / 1000).toFixed(1)} s` : ''}{consult?.geminiCached ? ' · instant (cached)' : ''} · draft only</div>
            </div>
            {done && <SignOff consult={consult!} />}
          </div>
          <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-2 dark:border-slate-800" role="tablist">
            {(
              [
                ['soap', 'SOAP note'],
                ['ddx', 'Possible causes'],
                ['rx', 'Prescriptions'],
                ['summary', 'Patient summary'],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${tab === id ? 'border-gem text-gem' : 'border-transparent text-slate-500 hover:text-ink dark:hover:text-white'}`}
              >
                {label}
                {id === 'rx' && consult?.suggestedPrescriptions && (
                  <span className="ml-1.5 rounded-full bg-gem-tint px-1.5 text-[10px] text-gem">{consult.suggestedPrescriptions.filter((p) => p.status === 'DRAFT').length}</span>
                )}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {!consult && <Empty />}
            {consult && pending && (online ? <Thinking /> : <PendingOffline />)}
            {consult?.geminiStatus === 'ERROR' && (
              <div className="rounded-xl bg-red-tint p-4 text-sm text-red-900">
                <b>Gemini call failed.</b> {consult.geminiError}
                <button onClick={() => runConsult(consult).catch((e) => setErr(e.message))} className="mt-2 block font-bold underline">
                  Retry
                </button>
              </div>
            )}
            {done && consult && (
              <div className="slide-in">
                {consult.safetyFlags && consult.safetyFlags.length > 0 && (
                  <div className="mb-4 rounded-xl border border-red/30 bg-red-tint p-3 text-sm text-red-900">
                    <div className="font-bold">Safety flags</div>
                    <ul className="mt-1 list-disc pl-5">
                      {consult.safetyFlags.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {tab === 'soap' && <Soap c={consult} />}
                {tab === 'ddx' && <Ddx c={consult} />}
                {tab === 'rx' && <Rx c={consult} />}
                {tab === 'summary' && <Summary c={consult} />}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

const SPEAKER_STYLE: Record<string, string> = {
  Doctor: 'bg-brand text-white',
  Patient: 'bg-slate-200 text-ink dark:bg-slate-700 dark:text-white',
  Caregiver: 'bg-amber-200 text-amber-950',
  Nurse: 'bg-indigo-200 text-indigo-950',
};

function ConversationDoc({ consult }: { consult?: HospitalConsultation }) {
  const turns = consult?.diarizedConversation;
  if (!turns?.length) return null;
  return (
    <section className="card slide-in p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="eyebrow flex items-center gap-1 text-gem!"><MessagesSquare className="size-3" /> Full conversation</div>
          <h3 className="mt-0.5 font-bold">{turns.length} turns · speaker-labelled by Gemini</h3>
        </div>
        <CopyBtn text={turns.map((t) => `${t.speaker}: ${t.text}`).join('\n')} />
      </div>
      <ol className="mt-4 space-y-3">
        {turns.map((t, i) => (
          <li key={i} className={`flex gap-3 ${t.speaker === 'Doctor' ? '' : 'flex-row-reverse text-right'}`}>
            <span className={`h-fit shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${SPEAKER_STYLE[t.speaker] ?? 'bg-slate-200'}`}>{t.speaker}</span>
            <p className="text-[15px] leading-relaxed">{t.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Soap({ c }: { c: HospitalConsultation }) {
  const s = c.soapNote!;
  const text = `S: ${s.subjective}\n\nO: ${s.objective}\n\nA: ${s.assessment}\n\nP: ${s.plan}`;
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <CopyBtn text={text} label="Copy to EHR" />
      </div>
      {(
        [
          ['S', 'Subjective', s.subjective],
          ['O', 'Objective', s.objective],
          ['A', 'Assessment', s.assessment],
          ['P', 'Plan', s.plan],
        ] as const
      ).map(([k, label, body]) => (
        <div key={k} className="flex gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ink text-lg font-black text-white dark:bg-slate-100 dark:text-ink">{k}</span>
          <div>
            <div className="text-xs font-bold tracking-wide text-slate-500 uppercase">{label}</div>
            <p className="mt-0.5 text-[15px] leading-relaxed whitespace-pre-line">{body}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

const URGENCY: Record<string, string> = {
  EMERGENT: 'bg-red text-white',
  URGENT: 'bg-yellow text-white',
  ROUTINE: 'bg-slate-200 text-slate-700',
};

function Ddx({ c }: { c: HospitalConsultation }) {
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-slate-500">Possible considerations — not a diagnosis.</p>
      {c.possibleDifferentials?.map((d, i) => (
        <div key={i} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-400">{i + 1}</span>
            <span className="font-bold">{d.condition}</span>
            <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold ${URGENCY[d.urgency] ?? URGENCY.ROUTINE}`}>{d.urgency}</span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{d.rationale}</p>
        </div>
      ))}
    </div>
  );
}

function Rx({ c }: { c: HospitalConsultation }) {
  const update = (i: number, patch: Partial<PrescriptionSuggestion>) => {
    const next = [...(c.suggestedPrescriptions ?? [])];
    next[i] = { ...next[i], ...patch };
    void db.consultations.update(c.id, { suggestedPrescriptions: next, signedOffAt: undefined });
  };
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-slate-500">Draft suggestions. Nothing is prescribed until you approve each line.</p>
      {c.suggestedPrescriptions?.map((p, i) => <RxCard key={i} p={p} onChange={(patch) => update(i, patch)} />)}
    </div>
  );
}

function RxCard({ p, onChange }: { p: PrescriptionSuggestion; onChange: (patch: Partial<PrescriptionSuggestion>) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.medicationOrAction);
  const status = p.status ?? 'DRAFT';
  return (
    <div
      className={`rounded-xl border p-3 transition ${
        status === 'APPROVED' ? 'border-green bg-green-tint/60' : status === 'DISMISSED' ? 'border-slate-200 opacity-50' : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-start gap-2">
        <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${status === 'APPROVED' ? 'bg-green text-white' : status === 'DISMISSED' ? 'bg-slate-300' : 'bg-gem-tint text-gem'}`}>{status}</span>
        {editing ? (
          <textarea className="input font-semibold" value={draft} onChange={(e) => setDraft(e.target.value)} />
        ) : (
          <div className={`font-bold ${status === 'DISMISSED' ? 'line-through' : ''}`}>{p.medicationOrAction}</div>
        )}
      </div>
      <p className="mt-2 text-sm">
        <span className="font-semibold text-slate-500">Tell the patient: </span>
        {p.descriptionSuggestion}
      </p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        <span className="font-semibold text-slate-500">Why: </span>
        {p.rationale}
      </p>
      {p.missingChecks?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {p.missingChecks.map((m) => (
            <span key={m} className="rounded-full bg-yellow-tint px-2 py-0.5 text-xs font-semibold text-amber-900">
              <TriangleAlert className="mr-1 inline size-3" />{m}
            </span>
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        {editing ? (
          <button onClick={() => (onChange({ medicationOrAction: draft, status: 'APPROVED', clinicianApproved: true }), setEditing(false))} className="btn-primary py-1.5">
            Save & approve
          </button>
        ) : (
          <>
            <button onClick={() => onChange({ status: 'APPROVED', clinicianApproved: true })} disabled={status === 'APPROVED'} className="btn bg-green py-1.5 text-white">
              <Check className="size-4" /> Approve
            </button>
            <button onClick={() => (setDraft(p.medicationOrAction), setEditing(true))} className="btn-ghost py-1.5">
              <Pencil className="size-4" /> Edit
            </button>
            <button onClick={() => onChange({ status: status === 'DISMISSED' ? 'DRAFT' : 'DISMISSED', clinicianApproved: false })} className="btn-ghost py-1.5">
              {status === 'DISMISSED' ? <><Undo2 className="size-4" /> Restore</> : <><X className="size-4" /> Dismiss</>}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Summary({ c }: { c: HospitalConsultation }) {
  const speech = useSpeech();
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-brand-tint/50 p-4 dark:bg-teal-950/40">
        <div className="flex items-center justify-between">
          <div className="eyebrow">For the patient · English</div>
          <div className="flex items-center gap-3">
            {speech.supported && (
              <button onClick={() => speech.toggle(c.patientSummary ?? '')} className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                {speech.speaking ? <Pause className="size-3.5" /> : <Volume2 className="size-3.5" />} {speech.speaking ? 'Stop' : 'Read aloud'}
              </button>
            )}
            <button onClick={() => window.print()} className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
              <Printer className="size-3.5" /> Print
            </button>
            <CopyBtn text={c.patientSummary ?? ''} />
          </div>
        </div>
        <p className="mt-2 text-[16px] leading-relaxed whitespace-pre-line">{c.patientSummary}</p>
      </div>
      {c.patientSummaryTranslated && (
        <div className="rounded-xl bg-amber-50 p-4 dark:bg-amber-950/30">
          <div className="flex items-center justify-between">
            <div className="eyebrow">For the patient · {c.patientLanguage}</div>
            <CopyBtn text={c.patientSummaryTranslated} />
          </div>
          <p className="mt-2 text-[16px] leading-relaxed whitespace-pre-line">{c.patientSummaryTranslated}</p>
          <p className="mt-2 text-xs text-slate-500">Machine translation — have a fluent staff member confirm before handing over.</p>
        </div>
      )}
    </div>
  );
}

function SignOff({ consult }: { consult: HospitalConsultation }) {
  const rx = consult.suggestedPrescriptions ?? [];
  const open = rx.filter((p) => (p.status ?? 'DRAFT') === 'DRAFT').length;
  if (consult.signedOffAt) return <span className="inline-flex items-center gap-1 rounded-full bg-green px-3 py-1 text-xs font-bold text-white"><Check className="size-3.5" /> Signed {new Date(consult.signedOffAt).toLocaleTimeString()}</span>;
  return (
    <button
      disabled={open > 0}
      onClick={() => db.consultations.update(consult.id, { signedOffAt: new Date().toISOString() })}
      className="btn-primary py-1.5 text-xs"
      title={open ? `Review ${open} draft suggestion(s) first` : 'Sign the note'}
    >
      {open ? `${open} drafts to review` : 'Sign note'}
    </button>
  );
}

function CopyBtn({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        setOk(true);
        setTimeout(() => setOk(false), 1200);
      }}
      className="text-xs font-semibold text-brand hover:underline"
    >
      {ok ? 'Copied' : label}
    </button>
  );
}

function Empty() {
  return (
    <div className="grid h-full place-items-center text-center">
      <div className="max-w-xs">
        <FileText className="mx-auto size-10 text-slate-300" />
        <p className="mt-2 font-bold">Your note will appear here</p>
        <p className="mt-1 text-sm text-slate-500">Record the consultation, then press the Gemini button. You get the full conversation, a SOAP note, possible causes, draft prescriptions and a summary for the patient.</p>
      </div>
    </div>
  );
}

function Thinking() {
  return (
    <div className="space-y-3" aria-busy>
      <div className="flex items-center gap-2 text-sm font-semibold text-gem"><Loader2 className="size-4 animate-spin" /> Gemini is listening to the consultation and writing the notes</div>
      {[80, 95, 70, 88, 60].map((w, i) => (
        <div key={i} className="shimmer h-4 rounded" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

function PendingOffline() {
  return (
    <div className="rounded-xl border border-dashed border-yellow bg-yellow-tint p-4 text-sm text-amber-950">
      <b>Waiting for signal.</b> The encounter is saved on this device and will be documented automatically when the connection returns.
    </div>
  );
}
