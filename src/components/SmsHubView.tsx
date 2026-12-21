import { Activity, ArrowRight, Database, CircleCheck, CircleX, FlaskConical, Inbox, Loader2, MessageSquareText, RadioTower, ShieldAlert, Sparkles, Trash2, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { FLAG_MEANING } from '../core/smsCodec';
import type { DecodedReferral, ReferralEnrichment, TriageLevel } from '../core/types';
import { api, useOnline } from '../lib/net';
import { EnrichmentCard, LEVEL_UI } from './ReferralSlipCard';

export interface HubRecord {
  id: string;
  payload: string;
  receivedAt: string;
  channel: 'APP_BURST' | 'SMS_GATEWAY';
  from?: string;
  decoded?: DecodedReferral;
  summary?: string;
  error?: string;
  voiceNote?: string;
  enrichment?: ReferralEnrichment;
  enrichmentStatus: 'PENDING' | 'DONE' | 'ERROR' | 'SKIPPED';
  enrichmentError?: string;
}

interface DistrictBrief {
  headline: string;
  alertLevel: 'NORMAL' | 'WATCH' | 'ALERT';
  signals: { title: string; evidence: string }[];
  actions: string[];
  model?: string;
}

const RANK = { RED: 0, YELLOW: 1, GREEN: 2 } as const;
type Filter = 'ALL' | TriageLevel;

export function SmsHubView({ onOpenConsult }: { onOpenConsult: (r: HubRecord) => void }) {
  const online = useOnline();
  const [items, setItems] = useState<HubRecord[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [raw, setRaw] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!online) return;
    api<HubRecord[]>('/api/sms/inbox').then(setItems, (e) => setErr(e.message));
    const es = new EventSource('/api/sms/stream');
    const upsert = (r: HubRecord) => setItems((xs) => [r, ...xs.filter((x) => x.id !== r.id)]);
    es.addEventListener('packet', (e) => {
      const r = JSON.parse((e as MessageEvent).data) as HubRecord;
      upsert(r);
      setFresh((s) => new Set(s).add(r.id));
      if (r.decoded?.level === 'RED') beep();
    });
    es.addEventListener('update', (e) => upsert(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('reset', () => api<HubRecord[]>('/api/sms/inbox').then(setItems, () => setItems([])));
    es.onerror = () => setErr('Live connection interrupted, reconnecting');
    es.onopen = () => setErr(null);
    return () => es.close();
  }, [online]);

  const sorted = useMemo(
    () =>
      [...items]
        .filter((r) => filter === 'ALL' || r.decoded?.level === filter)
        .sort((a, b) => {
          const ra = a.decoded ? RANK[a.decoded.level] : 3;
          const rb = b.decoded ? RANK[b.decoded.level] : 3;
          return ra - rb || b.receivedAt.localeCompare(a.receivedAt);
        }),
    [items, filter],
  );

  const stats = useMemo(() => {
    const c = { RED: 0, YELLOW: 0, GREEN: 0 };
    let tested = 0, pos = 0, invalid = 0, under5 = 0, bad = 0;
    for (const i of items) {
      if (!i.decoded) continue;
      c[i.decoded.level]++;
      if (i.decoded.rdt !== 'UNTESTED') tested++;
      if (i.decoded.rdt === 'POSITIVE') pos++;
      if (i.decoded.rdt === 'INVALID') invalid++;
      if ((i.decoded.ageYears ?? 99) < 5) under5++;
      if (!i.decoded.checksumValid) bad++;
    }
    return { c, total: items.length, tested, pos, invalid, under5, bad, positivity: tested ? Math.round((pos / tested) * 100) : null };
  }, [items]);

  const sel = sorted.find((r) => r.id === selected) ?? sorted[0];

  async function inject() {
    if (!raw.trim()) return;
    await api('/api/sms/inbound', { text: raw.trim(), from: 'basic phone' }).catch((e) => setErr(e.message));
    setRaw('');
  }

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-4 sm:py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="eyebrow flex items-center gap-1.5">
            <RadioTower className="size-3.5" /> Referral hospital intake
          </div>
          <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Incoming referrals</h1>
        </div>
        <div className="flex gap-2">
          <button onClick={() => api('/api/sms/seed', {}).catch((e) => setErr(e.message))} disabled={!online} className="btn-ghost" title="Add a realistic morning of referrals from five villages">
            <Database className="size-4" /> <span className="hidden sm:inline">Load sample day</span>
          </button>
          {items.length > 0 && (
            <button onClick={() => api('/api/sms/inbox', undefined, { method: 'DELETE' })} className="btn text-slate-500 hover:text-red" title="Clear all">
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      </div>

      {!online && <div className="mt-4 rounded-xl bg-yellow-tint px-4 py-3 text-sm font-semibold text-amber-900">This is the hospital side. It needs a connection: turn airplane mode off.</div>}
      {err && online && <div className="mt-4 rounded-xl bg-red-tint px-4 py-2 text-sm text-red-800">{err}</div>}

      {/* KPI row */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi icon={Inbox} label="Referrals" value={stats.total} />
        {(['RED', 'YELLOW', 'GREEN'] as const).map((l) => {
          const ui = LEVEL_UI[l];
          return (
            <button key={l} onClick={() => setFilter(filter === l ? 'ALL' : l)} className={`rounded-2xl p-3 text-left ring-2 transition ${ui.tint} ${filter === l ? 'ring-ink' : 'ring-transparent'}`}>
              <ui.Icon className={`size-5 ${ui.ink}`} />
              <div className={`mt-1 text-2xl font-black tabular-nums ${ui.ink}`}>{stats.c[l]}</div>
              <div className={`text-[11px] font-bold ${ui.ink}`}>{ui.title}</div>
            </button>
          );
        })}
        <Kpi icon={FlaskConical} label="Malaria positive" value={stats.positivity === null ? '—' : `${stats.positivity}%`} sub={`${stats.pos} of ${stats.tested} tested`} />
        <Kpi icon={Activity} label="Children under 5" value={stats.under5} sub={stats.invalid ? `${stats.invalid} invalid tests` : undefined} />
      </div>

      <DistrictBriefCard items={items} online={online} />

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <MessageSquareText className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-9 font-mono"
            placeholder="Paste an SMS from a basic phone: VT1|ID:...|CHK:.."
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && inject()}
          />
        </div>
        <button onClick={inject} disabled={!online} className="btn-ghost shrink-0">
          Receive SMS
        </button>
      </div>

      {sorted.length === 0 && online && (
        <div className="mt-8 rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
          <RadioTower className="mx-auto size-10 text-slate-400" />
          <div className="mt-2 font-bold">{filter === 'ALL' ? 'Waiting for village referrals' : `No ${LEVEL_UI[filter].title.toLowerCase()} referrals`}</div>
          <p className="mt-1 text-sm text-slate-500">They appear here the moment a health worker’s phone finds signal.</p>
        </div>
      )}

      {sorted.length > 0 && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
          {/* Queue */}
          <ul className="space-y-2 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-1">
            {sorted.map((r) => {
              const d = r.decoded;
              const ui = d ? LEVEL_UI[d.level] : null;
              const active = sel?.id === r.id;
              return (
                <li key={r.id}>
                  <button
                    onClick={() => setSelected(r.id)}
                    className={`card flex w-full items-center gap-3 p-3 text-left transition ${fresh.has(r.id) ? 'slide-in' : ''} ${active ? 'ring-2 ring-ink dark:ring-slate-200' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                  >
                    <span className={`grid size-11 shrink-0 place-items-center rounded-full text-white ${ui?.solid ?? 'bg-slate-500'}`}>
                      {ui ? <ui.Icon className="size-5" /> : <CircleX className="size-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{d ? `${patientLine(d)} · #${d.caseCode}` : 'Unreadable message'}</div>
                      <div className="truncate text-xs text-slate-500">{d ? d.flags.map((f) => FLAG_MEANING[f] ?? f).join(', ') || 'No danger signs' : r.error}</div>
                      {r.from && <div className="truncate text-[11px] font-semibold text-slate-400">{r.from}</div>}
                    </div>
                    <div className="text-right text-[11px] text-slate-500">
                      {new Date(r.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      <div className="mt-0.5">{r.enrichmentStatus === 'DONE' ? <Sparkles className="ml-auto size-3.5 text-gem" /> : r.enrichmentStatus === 'PENDING' ? <Loader2 className="ml-auto size-3.5 animate-spin text-gem" /> : null}</div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          {/* Detail */}
          {sel && <HubDetail r={sel} onOpen={() => onOpenConsult(sel)} />}
        </div>
      )}
    </div>
  );
}

function patientLine(d: DecodedReferral) {
  const age = d.ageYears === undefined ? '?' : d.ageYears < 1 ? `${Math.round(d.ageYears * 12)} mo` : `${d.ageYears} y`;
  return `${age} ${d.sex === 'F' ? 'female' : d.sex === 'M' ? 'male' : ''}`.trim();
}

function HubDetail({ r, onOpen }: { r: HubRecord; onOpen: () => void }) {
  const d = r.decoded;
  const ui = d ? LEVEL_UI[d.level] : null;
  return (
    <article className="card overflow-hidden lg:sticky lg:top-20 lg:self-start">
      <div className={`flex items-center gap-3 px-4 py-3 text-white ${ui?.solid ?? 'bg-slate-600'}`}>
        {ui ? <ui.Icon className="size-6" /> : <CircleX className="size-6" />}
        <div className="flex-1">
          <div className="font-black tracking-wide">{d ? `${ui!.title} · CASE ${d.caseCode}` : 'UNREADABLE MESSAGE'}</div>
          <div className="text-xs opacity-90">
            Received {new Date(r.receivedAt).toLocaleTimeString()} {r.channel === 'APP_BURST' ? 'from the app' : `by SMS ${r.from ?? ''}`}
          </div>
        </div>
        {d && (
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold ${d.checksumValid ? 'bg-white/25' : 'bg-black/40'}`} title="CRC-8 checksum">
            {d.checksumValid ? <CircleCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />} {d.checksumValid ? 'Intact' : 'Corrupted'}
          </span>
        )}
      </div>
      <div className="space-y-3 p-4">
        <div className="rounded-lg bg-ink px-3 py-2 font-mono text-xs break-all text-teal-200">{r.payload}</div>
        {r.error && <div className="rounded-lg bg-red-tint px-3 py-2 text-sm font-semibold text-red-800">{r.error}</div>}
        {d && (
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Kv k="Patient" v={patientLine(d)} />
            <Kv k="Temperature" v={d.temperatureC !== undefined ? `${d.temperatureC} °C` : 'Not taken'} />
            <Kv k="Cough" v={d.coughType === 'NONE' ? 'None' : `${d.coughType === 'WET' ? 'Wet' : 'Dry'}, ${d.coughDays ?? '?'} days`} />
            <Kv k="Malaria test" v={d.rdt[0] + d.rdt.slice(1).toLowerCase()} />
          </div>
        )}
        {d && d.flags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {d.flags.map((f) => (
              <span key={f} className="rounded-full bg-red-tint px-2.5 py-1 text-xs font-bold text-red-800">
                {FLAG_MEANING[f] ?? f}
              </span>
            ))}
          </div>
        )}
        {d && <EnrichmentCard e={r.enrichment} status={r.enrichmentStatus} error={r.enrichmentError} onRetry={() => api(`/api/sms/inbox/${r.id}/retry`, {})} />}
        {d && (
          <button onClick={onOpen} className="btn-gem w-full py-3">
            Start consultation <ArrowRight className="size-4" />
          </button>
        )}
      </div>
    </article>
  );
}

function DistrictBriefCard({ items, online }: { items: HubRecord[]; online: boolean }) {
  const [brief, setBrief] = useState<DistrictBrief | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cases = items.filter((i) => i.decoded && i.summary).map((i) => `${i.summary} From ${i.from ?? 'app'}. Received ${i.receivedAt}.`);
  async function run() {
    setBusy(true);
    setErr(null);
    try {
      setBrief(await api<DistrictBrief>('/api/gemini/district-brief', { cases }));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const tone = brief?.alertLevel === 'ALERT' ? 'border-red/40 bg-red-tint/60' : brief?.alertLevel === 'WATCH' ? 'border-yellow/40 bg-yellow-tint/60' : 'border-gem/30 bg-gem-tint/50';
  return (
    <section className={`mt-4 rounded-2xl border p-4 ${brief ? tone : 'border-dashed border-gem/40'}`}>
      <div className="flex flex-wrap items-center gap-3">
        <TrendingUp className="size-5 text-gem" />
        <div className="flex-1">
          <div className="font-bold">District outbreak watch</div>
          <div className="text-xs text-slate-500">Gemini looks across all referrals for malaria spikes, pneumonia in children, TB clusters and test-supply problems.</div>
        </div>
        <button onClick={run} disabled={!online || busy || cases.length === 0} className="btn-gem">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {brief ? 'Refresh' : 'Analyse referrals'}
        </button>
      </div>
      {err && <p className="mt-2 text-sm text-red-800">{err}</p>}
      {brief && (
        <div className="slide-in mt-3 grid gap-3 md:grid-cols-[1fr_1fr]">
          <div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-black text-white ${brief.alertLevel === 'ALERT' ? 'bg-red' : brief.alertLevel === 'WATCH' ? 'bg-yellow' : 'bg-green'}`}>{brief.alertLevel}</span>
              {brief.model && <span className="font-mono text-[10px] text-slate-500">{brief.model}</span>}
            </div>
            <p className="mt-1.5 text-[15px] font-semibold">{brief.headline}</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {brief.signals.map((s) => (
                <li key={s.title}>
                  <b>{s.title}.</b> <span className="text-slate-700 dark:text-slate-300">{s.evidence}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl bg-white/70 p-3 dark:bg-slate-900">
            <div className="text-xs font-bold text-slate-500 uppercase">Suggested actions</div>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {brief.actions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function Kpi({ icon: Icon, label, value, sub }: { icon: typeof Inbox; label: string; value: string | number; sub?: string }) {
  return (
    <div className="card p-3">
      <Icon className="size-5 text-slate-500" />
      <div className="mt-1 text-2xl font-black tabular-nums">{value}</div>
      <div className="text-[11px] font-bold text-slate-500">{label}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/60">
      <div className="text-[10px] font-semibold text-slate-500 uppercase">{k}</div>
      <div className="font-bold">{v}</div>
    </div>
  );
}

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
    o.onended = () => void ctx.close();
  } catch {
    /* audio needs a user gesture first */
  }
}
