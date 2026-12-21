import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CircleCheck, Clock, Plus, RefreshCw, Send, Sparkles, Users, WifiOff, type LucideIcon } from 'lucide-react';
import { db } from '../../core/db';
import type { TriageLevel } from '../../core/types';
import { useOnline } from '../../lib/net';
import { syncNow, useSync } from '../../lib/sync';
import { GeminiVisionCard } from '../RdtScanner';
import { EnrichmentCard, LEVEL_UI, PacketStatus, SmsPreview, TriageBanner } from '../ReferralSlipCard';
import { SlipSummary, TriageWizard } from './TriageWizard';

export function ChwApp({ tab }: { tab: string }) {
  const caseId = tab.startsWith('case-') ? tab.slice(5) : null;
  const current = caseId ? 'patients' : tab || 'new';
  return (
    <>
      {/* The wizard stays mounted so a half-done patient survives tab switches. */}
      <div className={current === 'new' ? '' : 'hidden'}>
        <div className="mx-auto max-w-6xl px-4 pt-4">
          <DesktopTabs current="new" />
        </div>
        <TriageWizard />
      </div>
      {current === 'patients' && (caseId ? <CaseDetail id={caseId} /> : <PatientList />)}
      {current === 'sync' && <SyncScreen />}
      <TabBar current={current} />
    </>
  );
}

function TabBar({ current }: { current: string }) {
  const queued = useLiveQuery(() => db.sms_outbox.where('status').anyOf('QUEUED', 'FAILED').count(), [], 0);
  const tabs: { id: string; label: string; Icon: LucideIcon; badge?: number }[] = [
    { id: 'new', label: 'New patient', Icon: Plus },
    { id: 'patients', label: 'Patients', Icon: Users },
    { id: 'sync', label: 'Send', Icon: Send, badge: queued },
  ];
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden dark:border-slate-800 dark:bg-[#0b1220]">
      <div className="mx-auto grid h-[68px] max-w-md grid-cols-3">
        {tabs.map((t) => (
          <a
            key={t.id}
            href={`#/chw/${t.id === 'new' ? '' : t.id}`}
            aria-current={current === t.id ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-1 text-xs font-semibold ${current === t.id ? 'text-brand' : 'text-slate-500'}`}
          >
            <t.Icon className="size-6" strokeWidth={current === t.id ? 2.4 : 2} />
            {t.label}
            {!!t.badge && <span className="absolute top-2 left-[56%] grid min-w-5 place-items-center rounded-full bg-yellow px-1 text-[11px] font-bold text-white">{t.badge}</span>}
          </a>
        ))}
      </div>
    </nav>
  );
}

// On desktop the tab bar is hidden, so give the same three destinations as a header row.
function DesktopTabs({ current }: { current: string }) {
  return (
    <div className="mb-4 hidden gap-2 lg:flex">
      {[
        ['', 'New patient', Plus],
        ['patients', 'Patients', Users],
        ['sync', 'Send', Send],
      ].map(([id, label, Icon]: any) => (
        <a key={id} href={`#/chw/${id}`} className={`btn ${current === (id || 'new') ? 'bg-ink text-white' : 'btn-ghost'}`}>
          <Icon className="size-4" /> {label}
        </a>
      ))}
    </div>
  );
}

function PatientList() {
  const cases = useLiveQuery(() => db.cases.orderBy('createdAt').reverse().toArray(), [], []);
  const counts = { RED: 0, YELLOW: 0, GREEN: 0 } as Record<TriageLevel, number>;
  cases.forEach((c) => counts[c.triage.level]++);
  return (
    <div className="mx-auto max-w-3xl px-3 pt-4 pb-28 sm:px-4">
      <DesktopTabs current="patients" />
      <h1 className="text-2xl font-black tracking-tight">Patients seen</h1>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(['RED', 'YELLOW', 'GREEN'] as const).map((l) => {
          const ui = LEVEL_UI[l];
          return (
            <div key={l} className={`rounded-xl p-3 ${ui.tint}`}>
              <ui.Icon className={`size-5 ${ui.ink}`} />
              <div className={`mt-1 text-2xl font-black ${ui.ink}`}>{counts[l]}</div>
              <div className={`text-[11px] font-bold ${ui.ink}`}>{ui.title}</div>
            </div>
          );
        })}
      </div>
      {cases.length === 0 && (
        <div className="mt-8 rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
          <Users className="mx-auto size-8 text-slate-400" />
          <p className="mt-2 font-bold">No patients yet</p>
          <a href="#/chw/" className="btn-primary mt-4">
            <Plus className="size-4" /> New patient
          </a>
        </div>
      )}
      <ul className="mt-4 space-y-2">
        {cases.map((c) => {
          const ui = LEVEL_UI[c.triage.level];
          return (
            <li key={c.id}>
              <a href={`#/chw/case-${c.id}`} className="card flex items-center gap-3 p-3 hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className={`grid size-11 shrink-0 place-items-center rounded-full text-white ${ui.solid}`}>
                  <ui.Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">
                    {c.symptoms.patientLabel}
                    {c.symptoms.ageYears !== undefined && <span className="font-medium text-slate-500"> · {c.symptoms.ageYears} y</span>}
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(c.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {ui.title}
                  </div>
                </div>
                <CaseBadge status={c.geminiStatus} />
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CaseBadge({ status }: { status: string }) {
  if (status === 'DONE')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-gem-tint px-2 py-1 text-[11px] font-bold text-gem">
        <Sparkles className="size-3" /> Handoff ready
      </span>
    );
  if (status === 'PENDING')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-yellow-tint px-2 py-1 text-[11px] font-bold text-amber-900">
        <Clock className="size-3" /> Waiting
      </span>
    );
  return <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">{status.toLowerCase()}</span>;
}

function CaseDetail({ id }: { id: string }) {
  const c = useLiveQuery(() => db.cases.get(id), [id]);
  const packet = useLiveQuery(() => db.sms_outbox.where('caseId').equals(id).first(), [id]);
  if (!c) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 pt-4 pb-28 sm:px-4">
      <a href="#/chw/patients" className="inline-flex items-center gap-1 text-sm font-semibold text-brand">
        <ArrowLeft className="size-4" /> All patients
      </a>
      <TriageBanner triage={c.triage} />
      <div className="card space-y-3 p-4">
        <SlipSummary sym={c.symptoms} rdt={c.rdt} cough={c.cough} />
        <SmsPreview payload={c.smsPayload} packet={packet} />
      </div>
      {c.rdt?.annotatedCropDataUrl && (
        <div className="card p-4">
          <div className="eyebrow">Malaria test photo</div>
          <img src={c.rdt.annotatedCropDataUrl} alt="Test window" className="mt-2 w-full rounded-lg" />
        </div>
      )}
      {c.rdt && <GeminiVisionCard v={c.rdt.geminiVerification} />}
      <EnrichmentCard e={c.enrichment} status={c.geminiStatus} error={c.geminiError} onRetry={() => db.cases.update(c.id, { geminiStatus: 'PENDING' }).then(syncNow)} />
    </div>
  );
}

function SyncScreen() {
  const online = useOnline();
  const sync = useSync();
  const items = useLiveQuery(() => db.sms_outbox.orderBy('createdAt').reverse().limit(30).toArray(), [], []);
  const queued = items.filter((i) => i.status !== 'SENT').length;
  return (
    <div className="mx-auto max-w-3xl px-3 pt-4 pb-28 sm:px-4">
      <DesktopTabs current="sync" />
      <h1 className="text-2xl font-black tracking-tight">Send to hospital</h1>
      <div className={`mt-3 flex items-center gap-3 rounded-2xl p-4 ${online ? 'bg-green-tint text-green-900' : 'bg-slate-800 text-white'}`}>
        {online ? <CircleCheck className="size-7 shrink-0" /> : <WifiOff className="size-7 shrink-0" />}
        <div>
          <div className="font-bold">{online ? 'Signal available' : 'No signal right now'}</div>
          <div className="text-sm opacity-90">
            {online ? 'Referrals are sent as SMS, then Gemini prepares the handoff.' : 'Keep working. Everything is saved on this phone and sends by itself later.'}
          </div>
        </div>
      </div>
      <button onClick={() => syncNow()} disabled={!online || sync.running || !queued} className="btn-primary mt-3 w-full py-3.5 text-base">
        <RefreshCw className={`size-5 ${sync.running ? 'animate-spin' : ''}`} /> {queued ? `Send ${queued} waiting` : 'All sent'}
      </button>

      <h2 className="mt-6 text-sm font-bold text-slate-500 uppercase">Referral messages</h2>
      <ul className="mt-2 space-y-2">
        {items.map((p) => (
          <li key={p.id} className="card p-3">
            <div className="font-mono text-xs break-all text-slate-700 dark:text-slate-300">{p.payload}</div>
            <div className="mt-1.5 text-xs">
              <span className="rounded bg-ink px-2 py-1">
                <PacketStatus packet={p} />
              </span>
            </div>
          </li>
        ))}
      </ul>

      {sync.log.length > 0 && (
        <>
          <h2 className="mt-6 text-sm font-bold text-slate-500 uppercase">Activity</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {sync.log.map((l, i) => (
              <li key={i} className={`flex gap-2 ${l.tone === 'err' ? 'text-red' : ''}`}>
                <span className="font-mono text-xs text-slate-400">{l.at}</span> {l.msg}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
