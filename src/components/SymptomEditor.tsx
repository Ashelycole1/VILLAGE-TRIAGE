import { Check, Plus } from 'lucide-react';
import { DANGER_SIGN_LABELS, DANGER_SIGNS, type CoughType, type DangerSign, type Sex, type SymptomSnapshot } from '../core/types';

const RED_SIGNS = new Set<DangerSign>(['UNCONSCIOUS', 'CONVULSIONS', 'UNABLE_TO_DRINK', 'LETHARGY', 'CHEST_INDRAWING', 'FAST_BREATHING']);

export function SymptomEditor({ value, onChange }: { value: SymptomSnapshot; onChange: (s: SymptomSnapshot) => void }) {
  const set = <K extends keyof SymptomSnapshot>(k: K, v: SymptomSnapshot[K]) => onChange({ ...value, [k]: v });
  const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s));
  const toggle = (d: DangerSign) =>
    set('dangerSigns', value.dangerSigns.includes(d) ? value.dangerSigns.filter((x) => x !== d) : [...value.dangerSigns, d]);

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-lg font-bold">Check the details</h2>
          <p className="text-sm text-slate-500">We filled these from your voice. Fix anything that is wrong.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {value.source === 'WHISPER_TINY' ? 'From voice' : 'Typed'}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Patient">
          <input className="input" value={value.patientLabel} onChange={(e) => set('patientLabel', e.target.value)} />
        </Field>
        <Field label="Age (years)">
          <input className="input" inputMode="decimal" value={value.ageYears ?? ''} onChange={(e) => set('ageYears', num(e.target.value))} placeholder="e.g. 4 or 0.5" />
        </Field>
        <Field label="Sex">
          <Seg options={['F', 'M', 'U']} value={value.sex ?? 'U'} onChange={(v) => set('sex', v as Sex)} />
        </Field>
        <Field label="Temp °C">
          <input className="input" inputMode="decimal" value={value.temperatureC ?? ''} onChange={(e) => set('temperatureC', num(e.target.value))} placeholder="37.0" />
        </Field>
        <Field label="Fever days">
          <input className="input" inputMode="numeric" value={value.feverDays ?? ''} onChange={(e) => set('feverDays', num(e.target.value))} />
        </Field>
        <Field label="Cough">
          <Seg options={['NONE', 'DRY', 'WET']} value={value.coughType ?? 'NONE'} onChange={(v) => set('coughType', v as CoughType)} />
        </Field>
        <Field label="Cough days">
          <input className="input" inputMode="numeric" value={value.coughDays ?? ''} onChange={(e) => set('coughDays', num(e.target.value))} />
        </Field>
        <Field label="Breaths/min · SpO₂">
          <div className="flex gap-1.5">
            <input className="input" inputMode="numeric" value={value.respiratoryRate ?? ''} onChange={(e) => set('respiratoryRate', num(e.target.value))} placeholder="RR" aria-label="Respiratory rate" />
            <input className="input" inputMode="numeric" value={value.spo2 ?? ''} onChange={(e) => set('spo2', num(e.target.value))} placeholder="%" aria-label="SpO2" />
          </div>
        </Field>
      </div>

      <div className="mt-4">
        <div className="text-xs font-semibold text-slate-500">Danger signs: tap any you see</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {DANGER_SIGNS.map((d) => {
            const on = value.dangerSigns.includes(d);
            const red = RED_SIGNS.has(d);
            return (
              <button
                key={d}
                onClick={() => toggle(d)}
                aria-pressed={on}
                className={`chip min-h-11 ${
                  on
                    ? red
                      ? 'border-red bg-red text-white'
                      : 'border-yellow bg-yellow text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {on ? <Check className="size-4" /> : <Plus className="size-4" />} {DANGER_SIGN_LABELS[d]}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function Seg({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex rounded-xl border border-slate-300 p-0.5 dark:border-slate-700">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${value === o ? 'bg-ink text-white dark:bg-slate-100 dark:text-ink' : 'text-slate-500'}`}
        >
          {o === 'NONE' ? 'None' : o === 'U' ? '?' : o[0] + o.slice(1).toLowerCase()}
        </button>
      ))}
    </div>
  );
}
