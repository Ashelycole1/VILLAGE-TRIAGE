import { ArrowRight, Download, MessageSquareText, RadioTower, ShieldCheck, Smartphone, Sparkles, Stethoscope, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTheme } from '../lib/theme';

const ROLES = [
  {
    href: '#/chw',
    icon: Smartphone,
    title: 'Health Worker',
    who: 'In the village',
    text: 'Talk about the patient, record the cough, photo the malaria test. Get RED, YELLOW or GREEN in seconds, with no internet.',
    tags: ['Works offline', 'Phone'],
    tone: 'from-teal-600 to-teal-800',
  },
  {
    href: '#/hub',
    icon: RadioTower,
    title: 'Referral Hub',
    who: 'At the hospital desk',
    text: 'See every referral arrive by SMS, most urgent first. Gemini turns each text message into a clear handoff for the doctor.',
    tags: ['Live dashboard', 'Desktop'],
    tone: 'from-slate-700 to-slate-900',
  },
  {
    href: '#/doctor',
    icon: Stethoscope,
    title: 'Doctor',
    who: 'In the consultation room',
    text: 'Talk with your patient. Gemini writes the conversation, the SOAP note, draft prescriptions and a summary in the patient’s language.',
    tags: ['Gemini copilot', 'Tablet or desktop'],
    tone: 'from-indigo-600 to-teal-700',
  },
];

export function RoleLanding() {
  useTheme();
  const install = useInstallPrompt();
  return (
    <div className="min-h-dvh bg-[radial-gradient(1200px_600px_at_10%_-10%,#ccfbf1,transparent),radial-gradient(900px_500px_at_110%_10%,#e0e7ff,transparent)] dark:bg-none">
      <div className="mx-auto max-w-6xl px-4 pt-8 pb-12 sm:pt-14">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="" className="size-11" />
          <div>
            <div className="text-xl font-black tracking-tight">VillageTriage</div>
            <div className="text-xs font-semibold text-brand">From the village to the doctor, even without internet</div>
          </div>
          {install && (
            <button onClick={install} className="btn-ghost ml-auto">
              <Download className="size-4" /> Install app
            </button>
          )}
        </div>

        <h1 className="mt-10 max-w-3xl text-3xl leading-[1.08] font-black tracking-tight sm:text-5xl">
          The sickest child gets seen first, even when the phone has no signal.
        </h1>
        <p className="mt-4 max-w-2xl text-base text-slate-600 sm:text-lg dark:text-slate-300">Choose who you are. Each role gets its own simple screen.</p>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {ROLES.map((r) => (
            <a
              key={r.href}
              href={r.href}
              className="group card flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-brand"
            >
              <div className={`flex items-center gap-3 bg-gradient-to-br ${r.tone} px-5 py-5 text-white`}>
                <span className="grid size-12 place-items-center rounded-xl bg-white/15">
                  <r.icon className="size-6" />
                </span>
                <div>
                  <div className="text-xl font-extrabold">{r.title}</div>
                  <div className="text-xs font-medium opacity-80">{r.who}</div>
                </div>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">{r.text}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {r.tags.map((t) => (
                    <span key={t} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t}
                    </span>
                  ))}
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-brand group-hover:gap-2.5">
                  Open <ArrowRight className="size-4 transition-all" />
                </span>
              </div>
            </a>
          ))}
        </div>

        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: WifiOff, t: 'Offline first', d: 'Speech, test reading and triage run on the phone.' },
            { icon: MessageSquareText, t: 'One SMS', d: 'A referral fits in 160 characters and reaches the hospital on 2G.' },
            { icon: ShieldCheck, t: 'Safe by design', d: 'Fixed WHO rules decide urgency. AI never lowers it.' },
            { icon: Sparkles, t: 'Gemini when online', d: 'Checks the test photo, writes notes, speaks the patient’s language.' },
          ].map((f) => (
            <div key={f.t} className="flex gap-3 rounded-2xl bg-white/70 p-4 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-slate-800">
              <f.icon className="mt-0.5 size-5 shrink-0 text-brand" />
              <div>
                <div className="text-sm font-bold">{f.t}</div>
                <div className="text-sm text-slate-600 dark:text-slate-400">{f.d}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function useInstallPrompt() {
  const [evt, setEvt] = useState<any>(null);
  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      setEvt(e);
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  return evt ? () => (evt.prompt(), setEvt(null)) : null;
}
