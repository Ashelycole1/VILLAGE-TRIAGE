import { useEffect, useSyncExternalStore } from 'react';

let dark = localStorage.getItem('vt.dark') === '1';
const subs = new Set<() => void>();
const apply = () => document.documentElement.classList.toggle('dark', dark);
apply();

export function useTheme() {
  const d = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => dark);
  useEffect(() => {
    apply();
  }, [d]);
  return {
    dark: d,
    setDark: (v: boolean) => {
      dark = v;
      localStorage.setItem('vt.dark', v ? '1' : '0');
      apply();
      subs.forEach((f) => f());
    },
  };
}
