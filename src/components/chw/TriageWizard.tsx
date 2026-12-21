import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowRight, Check, ClipboardCheck, FlaskConical, Mic, Plus, Printer, Send, Wind, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { detectCoughs, synthCoughs } from '../../core/coughDetector';
import { db, shortCode, uuid } from '../../core/db';
import { encodeReferral } from '../../core/smsCodec';
import { parseVoiceNote } from '../../core/symptomParser';
import { triage } from '../../core/triageTree';
import type { CoughAnalysis, RdtResult, SymptomSnapshot, TriageCase } from '../../core/types';
import type { QuickCase, StripKind } from '../../data/demoCases';
import { isOnline, useOnline } from '../../lib/net';
import { syncNow, useSync } from '../../lib/sync';
import { CoughCheck } from '../CoughCheck';
import { GeminiVisionCard, RdtScanner } from '../RdtScanner';
import { EnrichmentCard, LEVEL_UI, SmsPreview, TriageBanner } from '../ReferralSlipCard';
import { SymptomEditor } from '../SymptomEditor';
import { VoiceCapture } from '../VoiceCapture';

const STEPS: { label: string; Icon: LucideIcon }[] = [
  { label: 'Patient', Icon: Mic },
  { label: 'Cough', Icon: Wind },
  { label: 'Malaria test', Icon: FlaskConical },
  { label: 'Check', Icon: ClipboardCheck },
  { label: 'Result', Icon: Send },
];

const blank = (): SymptomSnapshot => ({ patientLabel: '', dangerSigns: [], rawVoiceNote: '', source: 'MANUAL', coughType: 'NONE' });

export function TriageWizard() {
  const online = useOnline();
  const [step, setStep] = useState(0);
  const [caseId, setCaseId] = useState(uuid);
  const code = useMemo(() => shortCode(caseId), [caseId]);
  const [sym, setSym] = useState<SymptomSnapshot>(blank);
  const [cough, setCough] = useState<CoughAnalysis>();
  const [rdt, setRdt] = useState<RdtResult>();
  const [rdtImg, setRdtImg] = useState<string>();
  const [demoStrip, setDemoStrip] = useState<{ kind: StripKind; n: number }>();
  const [savedId, setSavedId] = useState<string | null>(null);

  const decision = useMemo(() => triage({ symptoms: sym, rdt: rdt?.outcome ?? 'UNTESTED' }), [sym, rdt?.outcome]);
  const payload = useMemo(
    () =>
      encodeReferral({
        caseCode: code,
        ageYears: sym.ageYears,
        sex: sym.sex,
        temperatureC: sym.temperatureC,
        coughType: sym.coughType,
        coughDays: sym.coughDays,
        rdt: rdt?.outcome ?? 'UNTESTED',
        level: decision.level,
        flags: decision.flags,
        spo2: sym.spo2,
      }),
    [code, sym, rdt?.outcome, decision],
  );
  const saved = useLiveQuery(() => (savedId ? db.cases.get(savedId) : undefined), [savedId]);
  const packet = useLiveQuery(() => (savedId ? db.sms_outbox.where('caseId').equals(savedId).first() : undefined), [savedId]);
  const edited = () => setSavedId(null);

  function onNote(text: string, source: 'WHISPER_TINY' | 'MANUAL') {
    const p = parseVoiceNote(text, sym.patientLabel);
    setSym((s) => ({
      ...s,
      rawVoiceNote: text,
      source: source === 'WHISPER_TINY' || s.source === 'WHISPER_TINY' ? 'WHISPER_TINY' : 'MANUAL',
      ageYears: p.ageYears ?? s.ageYears,
      sex: p.sex !== 'U' ? p.sex : s.sex,
      temperatureC: p.temperatureC ?? s.temperatureC,
      feverDays: p.feverDays ?? s.feverDays,
      coughType: p.coughType !== 'NONE' ? p.coughType : s.coughType,
      coughDays: p.coughDays ?? s.coughDays,
      respiratoryRate: p.respiratoryRate ?? s.respiratoryRate,
      spo2: p.spo2 ?? s.spo2,
      dangerSigns: p.dangerSigns,
    }));
    edited();
  }

  function quick(c: QuickCase) {
    onNote(c.note, 'MANUAL');
    setDemoStrip({ kind: c.strip, n: Date.now() });
    if (c.coughSample) setCough(detectCoughs(synthCoughs({ count: 3, wet: c.coughSample === 'wet', seconds: 5 }), 16000).analysis);
  }

  async function save() {
    const now = new Date().toISOString();
    const rec: TriageCase = {
      id: caseId,
      code,
      createdAt: now,
      updatedAt: now,
      symptoms: { ...sym, patientLabel: sym.patientLabel || `Patient ${code}` },
      cough,
      rdt,
      rdtImageDataUrl: rdtImg,
      triage: decision,
      smsPayload: payload,
      geminiStatus: 'PENDING',
    };
    await db.transaction('rw', db.cases, db.sms_outbox, async () => {
      await db.cases.put(rec);
      await db.sms_outbox.where('caseId').equals(caseId).delete();
      await db.sms_outbox.put({ id: uuid(), caseId, payload, charCount: payload.length, status: 'QUEUED', createdAt: now });
    });
    setSavedId(caseId);
    if (isOnline()) void syncNow();
  }

  function reset() {
    setCaseId(uuid());
    setSym(blank());
    setCough(undefined);
    setRdt(undefined);
    setRdtImg(undefined);
    setSavedId(null);
    setStep(0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const goto = (n: number) => {
    setStep(Math.max(0, Math.min(STEPS.length - 1, n)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const ui = LEVEL_UI[decision.level];

  return (
    <div className="mx-auto max-w-6xl px-3 pt-3 pb-40 sm:px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6 lg:pb-12">
      <div>
        {/* Stepper */}
        <ol className="card mb-3 flex items-center justify-between gap-1 p-2" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s.label} className="flex-1">
              <button
                onClick={() => goto(i)}
                aria-current={i === step ? 'step' : undefined}
                className={`flex w-full flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition ${
                  i === step ? 'bg-ink text-white dark:bg-slate-100 dark:text-ink' : i < step ? 'text-brand' : 'text-slate-500'
                }`}
              >
                {i < step ? <Check className="size-5" /> : <s.Icon className="size-5" />}
                <span className="truncate">{s.label}</span>
              </button>
            </li>
          ))}
        </ol>

        {/* Live colour, always visible on phones */}
        <div className={`mb-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-white lg:hidden ${ui.solid}`}>
          <ui.Icon className="size-4" /> {ui.title}
          <span className="ml-auto font-mono text-xs opacity-80">#{code}</span>
        </div>

        <div className="slide-in" key={step}>
          {step === 0 && <VoiceCapture value={sym.rawVoiceNote} onChange={onNote} onQuickCase={quick} />}
          {step === 1 && <CoughCheck value={cough} onResult={(a) => (setCough(a), a.coughType !== 'NONE' && setSym((s) => ({ ...s, coughType: a.coughType })), edited())} />}
          {step === 2 && <RdtScanner value={rdt} demoRequest={demoStrip} onResult={(r, img) => (setRdt(r), setRdtImg(img), edited())} />}
          {step === 3 && <SymptomEditor value={sym} onChange={(s) => (setSym(s), edited())} />}
          {step === 4 && (
            <div className="space-y-3">
              <TriageBanner triage={decision} pulse={!!savedId} />
              <div className="card space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">Referral</h3>
                  {savedId && (
                    <button onClick={() => window.print()} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
                      <Printer className="size-3.5" /> Print slip
                    </button>
                  )}
                </div>
                <SlipSummary sym={sym} rdt={rdt} cough={cough} />
                <SmsPreview payload={payload} packet={packet} />
              </div>
              {saved?.rdt && <GeminiVisionCard v={saved.rdt.geminiVerification} />}
              {saved && (
                <EnrichmentCard e={saved.enrichment} status={saved.geminiStatus} error={saved.geminiError} onRetry={() => db.cases.update(saved.id, { geminiStatus: 'PENDING' }).then(syncNow)} />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Desktop side panel: live result */}
      <aside className="hidden space-y-3 lg:sticky lg:top-20 lg:block lg:self-start">
        <div className="eyebrow">Live result · WHO rules on this phone</div>
        <TriageBanner triage={decision} compact />
        <div className="card p-4">
          <SlipSummary sym={sym} rdt={rdt} cough={cough} />
        </div>
        <SmsPreview payload={payload} packet={packet} />
      </aside>

      {/* Bottom action bar (sits above the tab bar on phones) */}
      <div className="no-print fixed inset-x-0 bottom-[68px] z-20 border-t border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur lg:bottom-0 dark:border-slate-800 dark:bg-[#0b1220]/95">
        <div className="mx-auto flex max-w-6xl gap-2">
          {step > 0 && (
            <button onClick={() => goto(step - 1)} className="btn-ghost px-4 py-3.5" aria-label="Back">
              <ArrowLeft className="size-5" />
            </button>
          )}
          {step < 4 ? (
            <button onClick={() => goto(step + 1)} className="btn-primary flex-1 py-3.5 text-base">
              {step === 1 || step === 2 ? (step === 1 ? (cough ? 'Next' : 'Skip, no cough') : rdt ? 'Next' : 'Skip, no test') : 'Next'} <ArrowRight className="size-5" />
            </button>
          ) : !savedId ? (
            <button onClick={save} className={`btn flex-1 py-3.5 text-base text-white ${ui.solid} hover:brightness-110`}>
              <Send className="size-5" /> {online ? 'Save and send' : 'Save, send when signal returns'}
            </button>
          ) : (
            <>
              <SendState sent={packet?.status === 'SENT'} />
              <button onClick={reset} className="btn-primary flex-1 py-3.5 text-base">
                <Plus className="size-5" /> Next patient
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SendState({ sent }: { sent: boolean }) {
  const online = useOnline();
  const { running } = useSync();
  if (sent)
    return (
      <span className="btn flex-1 bg-green-tint py-3.5 text-green-800">
        <Check className="size-5" /> Sent
      </span>
    );
  return (
    <button onClick={() => syncNow()} disabled={!online || running} className="btn-ghost flex-1 py-3.5">
      <Send className="size-5" /> {online ? (running ? 'Sending' : 'Send now') : 'Waiting for signal'}
    </button>
  );
}

export function SlipSummary({ sym, rdt, cough }: { sym: SymptomSnapshot; rdt?: RdtResult; cough?: CoughAnalysis }) {
  const sex = sym.sex === 'F' ? 'female' : sym.sex === 'M' ? 'male' : '';
  const rows: [string, string][] = [
    ['Patient', [sym.patientLabel, sym.ageYears !== undefined ? `${sym.ageYears} years` : '', sex].filter(Boolean).join(' · ') || 'Not entered'],
    ['Temperature', sym.temperatureC !== undefined ? `${sym.temperatureC} °C${sym.feverDays ? `, fever ${sym.feverDays} days` : ''}` : 'Not taken'],
    ['Cough', sym.coughType && sym.coughType !== 'NONE' ? `${sym.coughType === 'WET' ? 'Wet' : 'Dry'}${sym.coughDays ? `, ${sym.coughDays} days` : ''}${cough ? `, ${cough.coughEvents} heard` : ''}` : 'None'],
    ['Malaria test', rdt ? `${rdt.outcome[0] + rdt.outcome.slice(1).toLowerCase()}${rdt.faintTestLine ? ' (faint line)' : ''}` : 'Not done'],
  ];
  if (sym.respiratoryRate || sym.spo2) rows.push(['Breathing', `${sym.respiratoryRate ?? '?'} per minute${sym.spo2 ? `, oxygen ${sym.spo2}%` : ''}`]);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-500">{k}</dt>
          <dd className="font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
