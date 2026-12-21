import { useEffect, useState } from 'react';
import { ChwApp } from './components/chw/ChwApp';
import { HospitalCopilotView, referralFromHub, type LinkedReferral } from './components/HospitalCopilotView';
import { RoleLanding } from './components/RoleLanding';
import { TopBar, type Role } from './components/shell/TopBar';
import { SmsHubView } from './components/SmsHubView';
import { SyncToast } from './components/SyncToast';
import { isOnline } from './lib/net';
import { syncNow } from './lib/sync';

type Route = { role: Role | null; sub: string };

function parse(): Route {
  const [, role = '', sub = ''] = location.hash.replace(/^#/, '').split('/');
  // Old links (#chw, #hub, #hospital) still work.
  const legacy: Record<string, Role> = { chw: 'chw', hub: 'hub', hospital: 'doctor' };
  const bare = location.hash.replace(/^#/, '');
  if (legacy[bare]) return { role: legacy[bare], sub: '' };
  return { role: (['chw', 'hub', 'doctor'] as Role[]).includes(role as Role) ? (role as Role) : null, sub };
}

export const go = (role: Role | '', sub = '') => {
  location.hash = role ? `/${role}${sub ? `/${sub}` : ''}` : '/';
};

export default function App() {
  const [route, setRoute] = useState(parse);
  const [linked, setLinked] = useState<LinkedReferral | null>(() => JSON.parse(localStorage.getItem('vt.linked') ?? 'null'));

  useEffect(() => {
    const h = () => {
      setRoute(parse());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  useEffect(() => localStorage.setItem('vt.linked', JSON.stringify(linked)), [linked]);
  useEffect(() => {
    if (isOnline()) void syncNow();
  }, []);

  if (!route.role) return <RoleLanding />;

  return (
    <div className="min-h-dvh">
      <TopBar role={route.role} />
      <main>
        {route.role === 'chw' && <ChwApp tab={route.sub} />}
        {route.role === 'hub' && (
          <SmsHubView
            onOpenConsult={(r) => {
              setLinked(referralFromHub(r));
              localStorage.removeItem('vt.consult');
              go('doctor');
            }}
          />
        )}
        {route.role === 'doctor' && <HospitalCopilotView key={linked?.caseCode ?? 'none'} linked={linked} clearLinked={() => setLinked(null)} />}
      </main>
      <SyncToast />
      {route.role !== 'chw' && (
        <footer className="no-print mx-auto max-w-7xl px-4 pt-6 pb-10 text-xs text-slate-500">
          Urgency is decided by fixed WHO iCCM/IMCI rules on the device and is never lowered by AI. Gemini output is a draft for licensed clinicians.
        </footer>
      )}
    </div>
  );
}
