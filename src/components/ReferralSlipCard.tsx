import { CircleAlert, CircleCheck, Clock, Copy, House, Hospital, Pause, RefreshCw, Siren, Sparkles, Volume2, XCircle, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { gsm7Length, SMS_LIMIT } from '../core/smsCodec';
import type { ReferralEnrichment, SmsPacket, TriageDecision, TriageLevel } from '../core/types';
import { useSpeech } from '../lib/speak';

export const LEVEL_UI: Record<TriageLevel, { title: string; plain: string; Icon: LucideIcon; solid: string; tint: string; ink: string; text: string }> = {
  RED: { title: 'URGENT REFERRAL', plain: 'Go to the hospital now', Icon: Siren, solid: 'bg-red', tint: 'bg-red-tint', ink: 'text-red-800', text: 'text-red' },
  YELLOW: { title: 'CLINIC TODAY', plain: 'See a clinician within 24 hours', Icon: Hospital, solid: 'bg-yellow', tint: 'bg-yellow-tint', ink: 'text-amber-900', text: 'text-yellow' },
  GREEN: { title: 'HOME CARE', plain: 'Care at home, come back if worse', Icon: House, solid: 'bg-green', tint: 'bg-green-tint', ink: 'text-green-800', text: 'text-green' },
};

export function LevelDot({ level, className = 'size-4' }: { level: TriageLevel; className?: string }) {
  const { Icon, text } = LEVEL_UI[level];
  return <Icon className={`${className} ${text}`} aria-label={level} />;
}

export function TriageBanner({ triage, pulse, compact }: { triage: TriageDecision; pulse?: boolean; compact?: boolean }) {
  const ui = LEVEL_UI[triage.level];
  const speech = useSpeech();
  const spoken = `${ui.plain}. ${triage.action}`;
  return (
    <div className={`overflow-hidden rounded-2xl ${ui.tint}`} role="status" aria-live="polite">
      <div className={`flex items-center gap-4 px-5 ${compact ? 'py-3' : 'py-5'} text-white ${ui.solid} ${pulse && triage.level === 'RED' ? 'pulse-red' : ''}`}>
        <span className={`grid ${compact ? 'size-10' : 'size-14'} shrink-0 place-items-center rounded-full bg-white/20`}>
          <ui.Icon className={compact ? 'size-5' : 'size-7'} />
        </span>
        <div className="min-w-0 flex-1">
          <div className={`${compact ? 'text-xl' : 'text-2xl sm:text-3xl'} leading-none font-black tracking-tight`}>{ui.title}</div>
          <div className="mt-1 text-sm font-semibold opacity-95">{ui.plain}</div>
        </div>
        {!compact && speech.supported && (
          <button onClick={() => speech.toggle(spoken)} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/20 hover:bg-white/30" aria-label="Read aloud">
            {speech.speaking ? <Pause className="size-5" /> : <Volume2 className="size-5" />}
          </button>
        )}
      </div>
      {!compact && (
        <>
          <div className={`px-5 py-3 text-[15px] font-semibold ${ui.ink}`}>{triage.action}</div>
          <div className="px-5 pb-1 text-xs font-bold text-slate-500 uppercase">Why</div>
          <ul className="space-y-1.5 px-5 pb-4">
            {triage.matches.map((m) => (
              <li key={m.id} className="flex items-start gap-2 text-sm text-slate-800">
                <LevelDot level={m.level} className="mt-0.5 size-4 shrink-0" />
                <span>{m.label}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function SmsPreview({ payload, packet }: { payload: string; packet?: SmsPacket }) {
  const [copied, setCopied] = useState(false);
  const len = gsm7Length(payload);
  return (
    <div className="rounded-xl bg-ink p-3.5 text-slate-100">
      <div className="flex items-center justify-between text-[11px] font-semibold tracking-wide text-slate-400">
        <span>SMS REFERRAL · works on any phone network</span>
        <span className={len > SMS_LIMIT ? 'text-red' : 'text-teal-300'}>
          {len}/{SMS_LIMIT}
        </span>
      </div>
      <div className="mt-2 font-mono text-[13px] leading-relaxed break-all text-teal-200">{payload}</div>
      <div className="mt-2 h-1 overflow-hidden rounded bg-slate-800">
        <div className="h-full bg-teal-400" style={{ width: `${Math.min(100, (len / SMS_LIMIT) * 100)}%` }} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <PacketStatus packet={packet} />
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(payload);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
          className="inline-flex items-center gap-1 font-semibold text-slate-300 hover:text-white"
        >
          <Copy className="size-3.5" /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

export function PacketStatus({ packet }: { packet?: SmsPacket }) {
  if (!packet) return <span className="text-slate-400">Not saved yet</span>;
  if (packet.status === 'SENT')
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-green-400">
        <CircleCheck className="size-3.5" /> Received by hospital {packet.sentAt && new Date(packet.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </span>
    );
  if (packet.status === 'FAILED')
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-red-400">
        <XCircle className="size-3.5" /> Not sent, will retry
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
      <Clock className="size-3.5" /> Waiting for signal
    </span>
  );
}

export function EnrichmentCard({ e, status, error, onRetry }: { e?: ReferralEnrichment; status: string; error?: string; onRetry?: () => void }) {
  const speech = useSpeech();
  const head = (
    <div className="eyebrow flex items-center gap-1 text-gem!">
      <Sparkles className="size-3" /> Gemini handoff for the doctor
    </div>
  );
  if (status === 'PENDING' && !e)
    return (
      <div className="rounded-xl border border-dashed border-gem/40 p-4">
        {head}
        <p className="mt-1.5 text-sm text-slate-500">When there is signal, Gemini cleans up the notes and writes a clear handoff for the doctor.</p>
      </div>
    );
  if (!e)
    return (
      <div className="rounded-xl border border-red/30 bg-red-tint p-4 text-sm text-red-900">
        {head}
        <p className="mt-1 flex items-start gap-1.5">
          <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error ?? 'Not available'}
        </p>
        {onRetry && (
          <button onClick={onRetry} className="mt-2 inline-flex items-center gap-1 text-xs font-bold underline">
            <RefreshCw className="size-3.5" /> Try again
          </button>
        )}
      </div>
    );
  return (
    <div className="slide-in rounded-xl border border-gem/30 bg-gem-tint/60 p-4 dark:bg-indigo-950/40">
      <div className="flex items-center justify-between">
        {head}
        {e.model && <span className="font-mono text-[10px] text-slate-500">{e.model}{e.cached ? ' · instant (cached)' : ''}</span>}
      </div>
      <p className="mt-2 text-[15px] leading-relaxed font-medium">{e.handoffBrief}</p>
      {e.missedDetails?.length > 0 && (
        <div className="mt-3">
          <div className="text-xs font-bold text-slate-600 dark:text-slate-300">The doctor should also ask</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
            {e.missedDetails.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 text-xs font-bold text-slate-600 dark:text-slate-300">Does the evidence match the colour?</div>
      <p className="text-sm">{e.consistencyWithTriage}</p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-gem">Cleaned notes and symptoms</summary>
        <p className="mt-2 rounded-lg bg-white/70 p-2 font-mono text-xs dark:bg-slate-900">{e.cleanedTranscript}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {e.structuredSymptoms?.map((s) => (
            <span key={s.symptom} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${s.present ? 'bg-ink text-white' : 'bg-slate-200 text-slate-500 line-through'}`} title={s.detail}>
              {s.symptom}
            </span>
          ))}
        </div>
      </details>
      <div className="mt-3 rounded-lg bg-white/80 p-3 text-sm dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-slate-600 dark:text-slate-300">Tell the family</div>
          {speech.supported && (
            <button onClick={() => speech.toggle(e.patientInstructions)} className="inline-flex items-center gap-1 text-xs font-bold text-brand">
              {speech.speaking ? <Pause className="size-3.5" /> : <Volume2 className="size-3.5" />} {speech.speaking ? 'Stop' : 'Read aloud'}
            </button>
          )}
        </div>
        {e.patientInstructions}
      </div>
    </div>
  );
}
