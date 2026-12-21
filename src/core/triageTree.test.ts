import { describe, expect, it } from 'vitest';
import { isFastBreathing, triage } from './triageTree';
import type { DangerSign, RdtOutcome, SymptomSnapshot } from './types';

const snap = (o: Partial<SymptomSnapshot> = {}): SymptomSnapshot => ({
  patientLabel: 'Test',
  dangerSigns: [],
  rawVoiceNote: '',
  source: 'MANUAL',
  ...o,
});
const run = (o: Partial<SymptomSnapshot>, rdt: RdtOutcome = 'UNTESTED') => triage({ symptoms: snap(o), rdt });

describe('triage — RED', () => {
  it.each<DangerSign>(['UNCONSCIOUS', 'CONVULSIONS', 'UNABLE_TO_DRINK', 'CHEST_INDRAWING', 'FAST_BREATHING'])(
    '%s alone is RED',
    (sign) => expect(run({ dangerSigns: [sign], ageYears: 3 }).level).toBe('RED'),
  );

  it('SpO2 < 90 is RED, 90 is not', () => {
    expect(run({ spo2: 89 }).level).toBe('RED');
    expect(run({ spo2: 90 }).level).toBe('GREEN');
  });

  it('RDT+ with fever ≥ 39.5 is RED; 39.4 is YELLOW', () => {
    expect(run({ temperatureC: 39.5 }, 'POSITIVE').level).toBe('RED');
    expect(run({ temperatureC: 39.4 }, 'POSITIVE').level).toBe('YELLOW');
  });

  it('RDT+ with persistent vomiting is RED', () => {
    expect(run({ dangerSigns: ['PERSISTENT_VOMITING'], ageYears: 30 }, 'POSITIVE').level).toBe('RED');
  });

  it('lethargic under-5 is RED; lethargic adult is YELLOW', () => {
    expect(run({ dangerSigns: ['LETHARGY'], ageYears: 2 }).level).toBe('RED');
    expect(run({ dangerSigns: ['LETHARGY'], ageYears: 30 }).level).toBe('YELLOW');
  });

  it('cough ≥ 14d with weight loss is a RED TB referral', () => {
    const d = run({ coughType: 'WET', coughDays: 21, dangerSigns: ['WEIGHT_LOSS'], ageYears: 40 });
    expect(d.level).toBe('RED');
    expect(d.flags).toContain('TB');
  });

  it('respiratory rate triggers fast breathing by IMCI age bands', () => {
    expect(isFastBreathing(0.5, 50)).toBe(true);
    expect(isFastBreathing(0.5, 49)).toBe(false);
    expect(isFastBreathing(3, 40)).toBe(true);
    expect(isFastBreathing(3, 39)).toBe(false);
    expect(run({ ageYears: 3, respiratoryRate: 44 }).level).toBe('RED');
  });

  it('the demo case: 4y girl, 39.2°C, wet cough 7d, chest indrawing, RDT+ → RED with CHEST,FEV', () => {
    const d = run(
      { ageYears: 4, sex: 'F', temperatureC: 39.2, coughType: 'WET', coughDays: 7, dangerSigns: ['CHEST_INDRAWING'] },
      'POSITIVE',
    );
    expect(d.level).toBe('RED');
    expect(d.flags).toEqual(expect.arrayContaining(['CHEST', 'FEV']));
    expect(d.matches[0].level).toBe('RED');
  });
});

describe('triage — YELLOW', () => {
  it('RDT+ without danger signs', () => expect(run({ temperatureC: 38.4 }, 'POSITIVE').level).toBe('YELLOW'));
  it('RDT invalid → repeat', () => {
    const d = run({}, 'INVALID');
    expect(d.level).toBe('YELLOW');
    expect(d.matches.map((m) => m.id)).toContain('Y-RDT-INV');
  });
  it('fever ≥ 38 for ≥ 3 days', () => expect(run({ temperatureC: 38.2, feverDays: 3 }, 'NEGATIVE').level).toBe('YELLOW'));
  it('wet cough ≥ 7 days', () => expect(run({ coughType: 'WET', coughDays: 7 }).level).toBe('YELLOW'));
  it('wheeze', () => expect(run({ dangerSigns: ['WHEEZE'] }).level).toBe('YELLOW'));
  it('dehydration', () => expect(run({ dangerSigns: ['DEHYDRATION'] }).level).toBe('YELLOW'));
  it('fever today with no malaria test is never home care', () =>
    expect(run({ temperatureC: 38.5 }, 'UNTESTED').level).toBe('YELLOW'));
  it('cough ≥ 14 days without TB signs → TB screen', () =>
    expect(run({ coughType: 'DRY', coughDays: 15 }).level).toBe('YELLOW'));
});

describe('triage — GREEN', () => {
  it('RDT−, afebrile, mild short cough', () => {
    const d = run({ temperatureC: 37.2, coughType: 'DRY', coughDays: 2 }, 'NEGATIVE');
    expect(d.level).toBe('GREEN');
    expect(d.action).toMatch(/Return immediately/);
  });
  it('fever with negative RDT is still clinic review', () =>
    expect(run({ temperatureC: 38.1 }, 'NEGATIVE').level).toBe('YELLOW'));
});

describe('triage — invariants', () => {
  it('a RED rule can never be downgraded by other findings', () => {
    const d = run({ dangerSigns: ['CONVULSIONS'], temperatureC: 36.8, coughType: 'NONE' }, 'NEGATIVE');
    expect(d.level).toBe('RED');
  });
  it('matches are sorted most-severe first', () => {
    const d = run({ dangerSigns: ['WHEEZE', 'CONVULSIONS'] }, 'POSITIVE');
    const ranks = d.matches.map((m) => ({ RED: 0, YELLOW: 1, GREEN: 2 })[m.level]);
    expect(ranks).toEqual([...ranks].sort());
  });
});
