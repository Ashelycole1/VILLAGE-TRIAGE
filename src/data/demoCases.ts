// Demo props: scripts match the WAV files in public/demo (synthesised offline with Windows SAPI).

export const NURSE_NOTE_AUDIO = '/demo/nurse-note.wav';
export const CONSULT_AUDIO = '/demo/consult.wav';

export const NURSE_NOTE_SCRIPT =
  'This is a four year old girl from Kasese village. She has had fever for three days, temperature thirty nine point two degrees. ' +
  'She has a wet cough for one week, and I can see chest indrawing. Breathing rate is forty eight. ' +
  'The mother says she is still breastfeeding and drinking. No convulsions. Malaria rapid test done.';

export const CONSULT_SCRIPT = `Good afternoon, I am Doctor Okello. I see the community health worker referred your daughter this morning. What has been happening?
She has had a hot body for three days, and a cough with phlegm. Last night she was breathing very fast, and she is not eating well.
Has she had any fits, or vomiting?
No fits. She vomited once yesterday.
Any medicines given at home?
Only paracetamol syrup.
Her temperature now is thirty nine degrees, respiratory rate fifty, oxygen saturation ninety three percent. I can hear crackles on the right side of the chest, and the malaria test from the village was positive. She weighs fourteen kilograms.
We will admit her, start treatment for severe malaria and pneumonia, and watch her breathing closely.
Thank you doctor. Will she be okay?
Most children recover well with treatment. The nurse will check on her every hour.`;

export interface QuickCase {
  label: string;
  note: string;
  strip: StripKind;
  coughSample?: 'wet' | 'dry';
}

export type StripKind = 'positive' | 'faint' | 'negative' | 'invalid';

export const QUICK_CASES: QuickCase[] = [
  { label: 'Febrile child, chest indrawing', note: NURSE_NOTE_SCRIPT, strip: 'positive', coughSample: 'wet' },
  {
    label: 'Malaria, no danger signs',
    note: 'Twenty eight year old woman, fever for two days, temperature 38.4. Mild headache. No cough. She is drinking well, not vomiting.',
    strip: 'faint',
  },
  {
    label: 'Mild cold',
    note: 'Seven year old boy with a dry cough for two days and a runny nose. Temperature 37.1. Playing normally, eating well.',
    strip: 'negative',
    coughSample: 'dry',
  },
  {
    label: 'Possible TB',
    note: 'Forty five year old man coughing for three weeks with blood in sputum and weight loss. Temperature 37.8. Oxygen saturation 94.',
    strip: 'invalid',
    coughSample: 'wet',
  },
];
