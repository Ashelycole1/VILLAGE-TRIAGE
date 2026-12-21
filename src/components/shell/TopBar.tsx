import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, Home, Inbox, Loader2, Moon, Plane, Sparkles, Sun, Wifi } from 'lucide-react';
import { db } from '../../core/db';
import { checkGemini, useGeminiHealth } from '../../lib/gemini';
import { setSimOffline, useOnline, useSimOffline } from '../../lib/net';
import { syncNow, useSync } from '../../lib/sync';
import { useTheme } from '../../lib/theme';

export type Role = 'chw' | 'hub' | 'doctor';

const ROLE_TITLE: Record<Role, string> = { chw: 'Health Worker', hub: 'Referral Hub', doctor: 'Doctor' };

export function TopBar({ role }: { role: Role }) {
  const { dark, setDark } = useTheme();
  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-[#0b1220]/95">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        <a href="#/" className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Back to role picker">
          <img src="/icon.svg" alt="" className="size-8" />
          <div className="leading-tight">
            <div className="text-[15px] font-extrabold tracking-tight">VillageTriage</div>
            <div className="text-[11px] font-semibold text-brand">{ROLE_TITLE[role]}</div>
          </div>
        </a>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <NetToggle />
          <GeminiPill />
          {role === 'chw' && <OutboxPill />}
          <button onClick={() => setDark(!dark)} className="grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={dark ? 'Light mode' : 'Dark mode'}>
            {dark ? <Sun className="size-4.5" /> : <Moon className="size-4.5" />}
          </button>
          <a href="#/" className="hidden size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100 sm:grid dark:hover:bg-slate-800" aria-label="Switch role">
            <Home className="size-4.5" />
          </a>
        </div>
      </div>
    </header>
  );
}

const pill = 'flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold whitespace-nowrap transition';

export function NetToggle() {
  const online = useOnline();
  const sim = useSimOffline();
  return (
    <button
      onClick={() => setSimOffline(!sim)}
      className={`${pill} ${online ? 'border-green/30 bg-green-tint text-green-800 dark:bg-green-950 dark:text-green-300' : 'border-slate-700 bg-slate-800 text-white'}`}
      title="Demo switch: simulate no signal"
      aria-label={online ? 'Online. Tap to simulate no signal' : 'No signal. Tap to go online'}
    >
      {online ? <Wifi className="size-4" /> : sim ? <Plane className="size-4" /> : <CloudOff className="size-4" />}
      <span className="hidden sm:inline">{online ? 'Online' : sim ? 'Airplane mode' : 'No signal'}</span>
    </button>
  );
}

export function GeminiPill() {
  const online = useOnline();
  const h = useGeminiHealth();
  const { running } = useSync();
  let cls = 'border-slate-200 text-slate-500 dark:border-slate-700';
  let text = 'Checking';
  let Icon = Sparkles;
  if (!online) {
    cls = 'border-yellow/40 bg-yellow-tint text-amber-900';
    text = 'AI waits for signal';
  } else if (running || h?.checking) {
    cls = 'border-gem/30 bg-gem-tint text-gem';
    text = running ? 'Syncing' : 'Checking';
    Icon = Loader2;
  } else if (h?.ok) {
    cls = 'border-gem/30 bg-gem-tint text-gem dark:bg-indigo-950 dark:text-indigo-300';
    text = 'Gemini Live';
  } else if (h) {
    cls = 'border-red/30 bg-red-tint text-red-800';
    text = h.configured ? 'Gemini error' : 'No Gemini key';
  }
  return (
    <button onClick={() => checkGemini(true)} className={`${pill} ${cls}`} title={h?.ok ? `${h.model} · ${h.latencyMs} ms` : h?.error ?? 'Check Gemini'}>
      <Icon className={`size-4 ${Icon === Loader2 ? 'animate-spin' : ''}`} />
      <span className="hidden sm:inline">{text}</span>
    </button>
  );
}

export function OutboxPill() {
  const online = useOnline();
  const queued = useLiveQuery(() => db.sms_outbox.where('status').anyOf('QUEUED', 'FAILED').count(), [], 0);
  return (
    <button
      onClick={() => online && syncNow()}
      className={`${pill} ${queued ? 'border-yellow/40 bg-yellow-tint text-amber-900' : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'}`}
      title={queued ? 'Referrals waiting for signal. Tap to send.' : 'Nothing waiting to send'}
      aria-label={`${queued} referrals waiting to send`}
    >
      <Inbox className="size-4" />
      {queued}
    </button>
  );
}
