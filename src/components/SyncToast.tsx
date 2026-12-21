import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSync } from '../lib/sync';

/** Live log of the offline, signal, Gemini sequence so viewers can follow it. */
export function SyncToast() {
  const { log } = useSync();
  const [visible, setVisible] = useState(false);
  const top = log[0];

  useEffect(() => {
    if (!top) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 4500);
    return () => clearTimeout(t);
  }, [top]);

  if (!top || !visible) return null;
  return (
    <div className="no-print pointer-events-none fixed top-16 left-1/2 z-40 w-[min(94vw,380px)] -translate-x-1/2 lg:top-auto lg:bottom-4 lg:left-4 lg:translate-x-0 space-y-1.5" aria-live="polite">
      {log.slice(0, 3).map((l, i) => (
        <div
          key={l.at + l.msg}
          className={`slide-in rounded-xl px-3.5 py-2 text-sm font-semibold shadow-lg ${
            l.tone === 'ok' ? 'bg-ink text-white' : l.tone === 'err' ? 'bg-red text-white' : 'bg-white text-ink ring-1 ring-slate-200'
          }`}
          style={{ opacity: 1 - i * 0.22 }}
        >
          <span className="flex items-start gap-2">
            {l.tone === 'ok' ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-teal-300" /> : l.tone === 'err' ? <CircleAlert className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0 text-brand" />}
            <span className="line-clamp-2">{l.msg}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
