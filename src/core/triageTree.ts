// Deterministic field triage, after WHO iCCM / IMCI danger-sign hierarchies.
// The colour assigned here is final in the field: no model may override it.

import type { DangerSign, RdtOutcome, RuleMatch, SymptomSnapshot, TriageDecision, TriageLevel } from './types';

export interface TriageInput {
  symptoms: SymptomSnapshot;
  rdt: RdtOutcome;
}

const ACTIONS: Record<TriageLevel, string> = {
  RED: 'Give pre-referral care, send SMS burst, transport to referral hospital now.',
  YELLOW: 'Refer for clinician exam within 24 hours. Return at once if any danger sign appears.',
  GREEN: 'Fluids, rest, continue feeding. Return immediately if any danger sign appears.',
};

/** IMCI fast-breathing thresholds (breaths / minute) by age. */
export function isFastBreathing(ageYears: number | undefined, rr: number | undefined): boolean {
  if (rr === undefined || ageYears === undefined) return false;
  if (ageYears < 2 / 12) return rr >= 60;
  if (ageYears < 1) return rr >= 50;
  if (ageYears < 5) return rr >= 40;
  if (ageYears < 12) return rr >= 30;
  return rr >= 24;
}

export function triage({ symptoms: s, rdt }: TriageInput): TriageDecision {
  const has = (d: DangerSign) => s.dangerSigns.includes(d);
  const m: RuleMatch[] = [];
  const flags = new Set<string>();
  const add = (id: string, level: TriageLevel, label: string, flag?: string) => {
    m.push({ id, level, label });
    if (flag) flags.add(flag);
  };

  const temp = s.temperatureC;
  const age = s.ageYears;
  const coughDays = s.coughType && s.coughType !== 'NONE' ? s.coughDays ?? 0 : 0;
  const fastBreathing = has('FAST_BREATHING') || isFastBreathing(age, s.respiratoryRate);

  // ---- RED: general danger signs -------------------------------------------
  if (has('UNCONSCIOUS')) add('R-UNC', 'RED', 'Unconscious / not responsive', 'UNC');
  if (has('CONVULSIONS')) add('R-CONV', 'RED', 'Convulsions', 'CONV');
  if (has('UNABLE_TO_DRINK')) add('R-DRINK', 'RED', 'Unable to drink or breastfeed', 'DRINK');
  if (has('LETHARGY') && (age === undefined || age < 5))
    add('R-LETH', 'RED', 'Lethargic child (IMCI general danger sign)', 'LETH');
  if (has('CHEST_INDRAWING')) add('R-CHEST', 'RED', 'Chest indrawing', 'CHEST');
  if (fastBreathing)
    add('R-BR', 'RED', `Fast breathing${s.respiratoryRate ? ` (${s.respiratoryRate}/min)` : ''}`, 'BR');
  if (s.spo2 !== undefined && s.spo2 < 90) add('R-SPO2', 'RED', `SpO2 ${s.spo2}% (< 90%)`, 'SPO2');

  // ---- RED: malaria with complicating features -------------------------------
  if (rdt === 'POSITIVE') {
    if (temp !== undefined && temp >= 39.5) add('R-MAL-FEV', 'RED', `Malaria RDT+ with fever ${temp}°C (≥ 39.5)`, 'FEV');
    if (age !== undefined && age < 5 && has('LETHARGY')) add('R-MAL-LETH', 'RED', 'Malaria RDT+ in child < 5 with lethargy', 'LETH');
    if (has('PERSISTENT_VOMITING')) add('R-MAL-VOM', 'RED', 'Malaria RDT+ with persistent vomiting', 'VOM');
  }

  // ---- RED: presumptive TB ---------------------------------------------------
  if (coughDays >= 14 && (has('WEIGHT_LOSS') || has('BLOOD_SPUTUM')))
    add('R-TB', 'RED', `Cough ${coughDays}d with ${has('BLOOD_SPUTUM') ? 'blood in sputum' : 'weight loss'} — TB referral`, 'TB');

  // ---- YELLOW ----------------------------------------------------------------
  if (rdt === 'POSITIVE') add('Y-MAL', 'YELLOW', 'Malaria RDT positive');
  if (rdt === 'INVALID') add('Y-RDT-INV', 'YELLOW', 'RDT invalid — repeat test', 'RDTX');
  if (temp !== undefined && temp >= 38 && (s.feverDays ?? 0) >= 3)
    add('Y-FEV3', 'YELLOW', `Fever ${temp}°C for ${s.feverDays} days`, 'FEV');
  if (s.coughType === 'WET' && coughDays >= 7) add('Y-WET', 'YELLOW', `Persistent wet cough (${coughDays}d)`);
  if (has('WHEEZE')) add('Y-WHZ', 'YELLOW', 'Wheeze', 'WHZ');
  if (has('DEHYDRATION')) add('Y-DEHY', 'YELLOW', 'Dehydration signs', 'DEHY');
  if (has('PERSISTENT_VOMITING') && rdt !== 'POSITIVE') add('Y-VOM', 'YELLOW', 'Persistent vomiting', 'VOM');
  if (has('LETHARGY') && age !== undefined && age >= 5) add('Y-LETH', 'YELLOW', 'Lethargy (adult / older child)', 'LETH');
  if (coughDays >= 14 && !flags.has('TB')) add('Y-TB-SCREEN', 'YELLOW', `Cough ≥ 14 days (${coughDays}d) — TB screen`, 'TB');
  if ((has('WEIGHT_LOSS') || has('BLOOD_SPUTUM')) && coughDays < 14)
    add('Y-TB-SIGN', 'YELLOW', 'Weight loss / blood in sputum — needs exam');
  if (temp !== undefined && temp >= 38) flags.add('FEV');

  let level: TriageLevel = m.some((r) => r.level === 'RED')
    ? 'RED'
    : m.some((r) => r.level === 'YELLOW')
      ? 'YELLOW'
      : 'GREEN';

  // ---- GREEN guard: home care only if every green criterion holds -------------
  if (level === 'GREEN') {
    const feverNow = temp !== undefined && temp >= 38;
    const longCough = coughDays >= 7;
    if (feverNow && rdt === 'UNTESTED') {
      add('Y-FEV-NORDT', 'YELLOW', `Fever ${temp}°C without malaria test — test or refer`, 'FEV');
      level = 'YELLOW';
    } else if (feverNow) {
      add('Y-FEV', 'YELLOW', `Fever ${temp}°C — clinic review`, 'FEV');
      level = 'YELLOW';
    } else if (longCough) {
      add('Y-COUGH7', 'YELLOW', `Cough ${coughDays} days — clinic review`);
      level = 'YELLOW';
    } else {
      add('G-OK', 'GREEN', 'No danger signs, no fever, mild or no cough');
    }
  }

  // Red first, then yellow — the order a stressed reader needs.
  const rank: Record<TriageLevel, number> = { RED: 0, YELLOW: 1, GREEN: 2 };
  m.sort((a, b) => rank[a.level] - rank[b.level]);

  return { level, matches: m, action: ACTIONS[level], flags: [...flags] };
}
