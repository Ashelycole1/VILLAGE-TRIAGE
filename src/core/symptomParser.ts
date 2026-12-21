// Offline keyword / regex extraction from a nurse voice note (Whisper output).
// Deliberately simple and auditable; Gemini cleans it up later when online.

import type { CoughType, DangerSign, Sex, SymptomSnapshot } from './types';

const NUM_WORDS: Record<string, number> = {
  zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  several: 3, few: 3, couple: 2,
};
const NUM = String.raw`(\d+(?:\.\d+)?|${Object.keys(NUM_WORDS).join('|')})`;

function toNum(s: string): number {
  const n = Number(s);
  return Number.isNaN(n) ? NUM_WORDS[s.toLowerCase()] ?? NaN : n;
}

/** "twenty five" -> "25", "thirty nine point two" -> "39.2" so the regexes see digits. */
export function normalizeNumbers(text: string): string {
  let t = text.toLowerCase().replace(/[‐-―]/g, '-');
  const tens = 'twenty|thirty|forty|fifty|sixty|seventy';
  const ones = 'one|two|three|four|five|six|seven|eight|nine';
  t = t.replace(new RegExp(`\\b(${tens})[ -](${ones})\\b`, 'g'), (_, a, b) => String(NUM_WORDS[a] + NUM_WORDS[b]));
  t = t.replace(/\b(\d+|[a-z]+) point (\d|[a-z]+)\b/g, (m, a, b) => {
    const x = toNum(a);
    const y = toNum(b);
    return Number.isNaN(x) || Number.isNaN(y) || y > 9 ? m : `${x}.${y}`;
  });
  return t;
}

const DURATION = String.raw`${NUM}[\s-]*(day|days|week|weeks|month|months)`;

function durationDays(n: string, unit: string): number {
  const v = toNum(n);
  if (unit.startsWith('week')) return Math.round(v * 7);
  if (unit.startsWith('month')) return Math.round(v * 30);
  return Math.round(v);
}

const NEGATORS = /\b(no|not|denies|denied|without|never|nor|negative for|absent)\b[^.;,]*$/;

/** True if the keyword hit at `idx` is negated earlier in the same clause. */
function negated(text: string, idx: number): boolean {
  const start = Math.max(text.lastIndexOf('.', idx), text.lastIndexOf(';', idx), text.lastIndexOf(',', idx), idx - 40);
  return NEGATORS.test(text.slice(Math.max(0, start), idx));
}

function findPositive(text: string, re: RegExp): boolean {
  const g = new RegExp(re.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = g.exec(text))) if (!negated(text, m.index)) return true;
  return false;
}

const SIGN_PATTERNS: Record<DangerSign, RegExp> = {
  UNCONSCIOUS: /\b(unconscious|unresponsive|not responding|cannot be woken|can't be woken|passed out|coma)\b/,
  CONVULSIONS: /\b(convuls\w*|seizur\w*|fits|fitting|jerking)\b/,
  UNABLE_TO_DRINK: /\b(unable to (drink|breast ?feed|feed)|cannot (drink|breast ?feed)|can't (drink|breast ?feed)|not (drinking|breast ?feeding)|refus\w* (to drink|feeds?|the breast))\b/,
  LETHARGY: /\b(letharg\w*|very sleepy|abnormally sleepy|floppy|very weak|drowsy)\b/,
  CHEST_INDRAWING: /\b(chest (in-?drawing|indrawing|pulling in|retraction\w*)|lower chest wall (in-?drawing|pulls in)|subcostal retraction\w*|indrawing)\b/,
  FAST_BREATHING: /\b(breathing (fast|very fast|rapidly|quickly)|fast breathing|rapid breathing|tachypn\w*|breathless\w*|difficulty breathing|short(ness)? of breath)\b/,
  PERSISTENT_VOMITING: /\b(vomit\w* everything|vomit\w* (all|repeatedly|persistently|a lot)|persistent vomit\w*|keeps (on )?vomiting|vomit\w* (several|many) times)\b/,
  WEIGHT_LOSS: /\b(weight loss|losing weight|lost weight|getting thin)\b/,
  BLOOD_SPUTUM: /\b(blood(-| )?(stained|tinged|in (the )?(sputum|phlegm|cough))|coughing (up )?blood|haemoptysis|hemoptysis)\b/,
  WHEEZE: /\b(wheez\w*)\b/,
  DEHYDRATION: /\b(dehydrat\w*|sunken eyes|skin pinch\w*|dry mouth|very thirsty)\b/,
};

export function parseVoiceNote(raw: string, patientLabel = 'Patient'): SymptomSnapshot {
  const t = normalizeNumbers(raw);
  const out: SymptomSnapshot = { patientLabel, dangerSigns: [], rawVoiceNote: raw, source: 'WHISPER_TINY' };

  // Age
  let m =
    new RegExp(`${NUM}[\\s-]*(year|yr|month|week)s?[\\s-]*old`).exec(t) ??
    new RegExp(`\\baged?\\s+${NUM}\\s*(year|yr|month|week)?`).exec(t);
  if (m) {
    const v = toNum(m[1]);
    const unit = m[2] ?? 'year';
    out.ageYears = unit.startsWith('month') ? +(v / 12).toFixed(2) : unit.startsWith('week') ? +(v / 52).toFixed(2) : v;
  }

  // Sex
  const female = /\b(girl|female|daughter|woman|lady)\b/.exec(t);
  const male = /\b(boy|male|son|man|gentleman)\b/.exec(t);
  if (female && (!male || female.index < male.index)) out.sex = 'F';
  else if (male) out.sex = 'M';
  else {
    const she = (t.match(/\b(she|her)\b/g) ?? []).length;
    const he = (t.match(/\b(he|him|his)\b/g) ?? []).length;
    out.sex = (she > he ? 'F' : he > she ? 'M' : 'U') as Sex;
  }

  // Temperature: "39.2 degrees", "temperature of 39.2", "temp 38"
  m =
    /\b(?:temp(?:erature)?|fever)\D{0,20}?(\d{2,3}(?:\.\d)?)\b/.exec(t) ??
    /\b(\d{2,3}(?:\.\d)?)\s*(?:°|degrees?|deg|celsius|c\b)/.exec(t);
  if (m) {
    const v = Number(m[1]);
    if (v >= 34 && v <= 43) out.temperatureC = v;
    else if (v >= 93 && v <= 109) out.temperatureC = +(((v - 32) * 5) / 9).toFixed(1); // Fahrenheit
  }

  // Fever duration
  m = new RegExp(`fever[^.]{0,30}?(?:for|since|past|last)\\s+(?:the\\s+)?(?:past\\s+|last\\s+)?${DURATION}`).exec(t) ??
    new RegExp(`${DURATION}\\s+of\\s+fever`).exec(t);
  if (m) out.feverDays = durationDays(m[1], m[2]);

  // Cough
  const coughHit = /\bcough\w*/.exec(t);
  if (coughHit && !negated(t, coughHit.index)) {
    const near = t.slice(Math.max(0, coughHit.index - 60), coughHit.index + 80);
    const wet = /\b(wet|productive|phlegm|sputum|mucus|chesty|rattl\w*)\b/.test(near);
    const dry = /\b(dry|tickly|non-?productive|hacking)\b/.test(near);
    out.coughType = (wet ? 'WET' : dry ? 'DRY' : 'DRY') as CoughType;
    const dm =
      new RegExp(`cough\\w*[^.]{0,40}?(?:for|since|past|last)\\s+(?:the\\s+)?(?:past\\s+|last\\s+)?${DURATION}`).exec(t) ??
      new RegExp(`${DURATION}\\s+(?:of\\s+)?(?:a\\s+)?(?:wet\\s+|dry\\s+)?cough`).exec(t) ??
      new RegExp(`cough\\w*[\\s,]+${DURATION}`).exec(t);
    if (dm) out.coughDays = durationDays(dm[1], dm[2]);
  } else {
    out.coughType = 'NONE';
  }

  // Respiratory rate / SpO2
  m = /\b(?:respiratory rate|breathing rate|resp(?:iratory)? rate|rr)\D{0,12}(\d{2,3})\b/.exec(t) ??
    /\b(\d{2,3})\s*breaths/.exec(t);
  if (m) out.respiratoryRate = Number(m[1]);
  m = /\b(?:spo2|sp o2|oxygen(?: saturation| sat| level)?|sats?|saturation)\D{0,12}(\d{2,3})\b/.exec(t);
  if (m && Number(m[1]) <= 100) out.spo2 = Number(m[1]);

  for (const [sign, re] of Object.entries(SIGN_PATTERNS) as [DangerSign, RegExp][]) {
    if (findPositive(t, re)) out.dangerSigns.push(sign);
  }
  // Plain "vomiting" alone is only persistent if stated so; keep it but note it in UI as editable.
  return out;
}
