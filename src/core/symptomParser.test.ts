import { describe, expect, it } from 'vitest';
import { normalizeNumbers, parseVoiceNote } from './symptomParser';

describe('symptomParser', () => {
  it('reads the demo nurse note', () => {
    const s = parseVoiceNote(
      'This is a four year old girl with fever for three days, temperature thirty nine point two. ' +
        'She has a wet cough for one week and I can see chest indrawing. The mother says she is still drinking. No convulsions.',
    );
    expect(s.ageYears).toBe(4);
    expect(s.sex).toBe('F');
    expect(s.temperatureC).toBe(39.2);
    expect(s.feverDays).toBe(3);
    expect(s.coughType).toBe('WET');
    expect(s.coughDays).toBe(7);
    expect(s.dangerSigns).toContain('CHEST_INDRAWING');
    expect(s.dangerSigns).not.toContain('CONVULSIONS');
    expect(s.dangerSigns).not.toContain('UNABLE_TO_DRINK');
  });

  it('reads real Whisper Tiny output of the demo audio', () => {
    const s = parseVoiceNote(
      "This is a 4-year old girl from Case's village. She has had fever for 3 days, temperature 39.2 degrees. She has a wet cough for 1 week, and I can see chest-indrawing. Breathing rate is 48. The mother says she is still breastfeeding and drinking. No convulsions. Malaria rapid test done.",
    );
    expect(s).toMatchObject({ ageYears: 4, sex: 'F', temperatureC: 39.2, feverDays: 3, coughType: 'WET', coughDays: 7, respiratoryRate: 48 });
    expect(s.dangerSigns).toEqual(['CHEST_INDRAWING']);
  });

  it('handles digits, months and Fahrenheit', () => {
    const s = parseVoiceNote('18 month old boy, temp 102.2 F, dry cough 2 days, breathing fast, respiratory rate 52');
    expect(s.ageYears).toBe(1.5);
    expect(s.sex).toBe('M');
    expect(s.temperatureC).toBe(39);
    expect(s.coughType).toBe('DRY');
    expect(s.coughDays).toBe(2);
    expect(s.respiratoryRate).toBe(52);
    expect(s.dangerSigns).toContain('FAST_BREATHING');
  });

  it('respects negation', () => {
    const s = parseVoiceNote('Adult man, 35 years old. No cough. Denies vomiting everything. Not lethargic.');
    expect(s.coughType).toBe('NONE');
    expect(s.dangerSigns).toEqual([]);
  });

  it('catches TB-pattern details and SpO2', () => {
    const s = parseVoiceNote('A 40 year old woman coughing for three weeks with blood in sputum and weight loss. Oxygen saturation 88.');
    expect(s.coughDays).toBe(21);
    expect(s.dangerSigns).toEqual(expect.arrayContaining(['BLOOD_SPUTUM', 'WEIGHT_LOSS']));
    expect(s.spo2).toBe(88);
  });

  it('a mother mentioned in a note about a boy does not make the patient female', () => {
    expect(parseVoiceNote('Two year old boy, his mother says he had fits this morning.').sex).toBe('M');
  });

  it('normalizes spoken numbers', () => {
    expect(normalizeNumbers('thirty nine point two')).toBe('39.2');
    expect(normalizeNumbers('twenty-one days')).toBe('21 days');
  });
});
