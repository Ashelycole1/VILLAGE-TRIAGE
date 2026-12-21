// Compressed single-segment SMS referral codec.
//   VT1|ID:8F2A|P:4F|T:39.2|C:W7|R:P|L:RED|DF:CHEST,FEV|O:88|CHK:A4
// Every packet is pure GSM-7 basic charset and <= 160 chars, with a CRC-8 tail.

import type { CoughType, DecodedReferral, RdtOutcome, Sex, TriageLevel } from './types';

export const SMS_LIMIT = 160;
export const PROTOCOL = 'VT1';

// GSM 03.38 basic character set (no escape-table chars, so 1 septet each).
const GSM7_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM7_SET = new Set(GSM7_BASIC);
// Extension table: valid GSM-7 but each costs an escape + char = 2 septets. '|' is one of them.
const GSM7_EXT = new Set('^{}\\[~]|€\f');

export function isGsm7(s: string): boolean {
  for (const ch of s) if (!GSM7_SET.has(ch) && !GSM7_EXT.has(ch)) return false;
  return true;
}

/** Length in GSM-7 septets — what actually has to fit in one 160-septet SMS segment. */
export function gsm7Length(s: string): number {
  let n = 0;
  for (const ch of s) n += GSM7_EXT.has(ch) ? 2 : 1;
  return n;
}

/** CRC-8 (poly 0x07, init 0x00) — 2 hex chars. */
export function crc8(s: string): string {
  let crc = 0;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) & 0xff;
    for (let b = 0; b < 8; b++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc.toString(16).toUpperCase().padStart(2, '0');
}

const LEVEL_CODE: Record<TriageLevel, string> = { RED: 'RED', YELLOW: 'YEL', GREEN: 'GRN' };
const CODE_LEVEL: Record<string, TriageLevel> = { RED: 'RED', YEL: 'YELLOW', GRN: 'GREEN' };
const RDT_CODE: Record<RdtOutcome, string> = { POSITIVE: 'P', NEGATIVE: 'N', INVALID: 'I', UNTESTED: 'U' };
const CODE_RDT: Record<string, RdtOutcome> = { P: 'POSITIVE', N: 'NEGATIVE', I: 'INVALID', U: 'UNTESTED' };

/** Human meaning of each danger-flag code, for the hospital decoder. */
export const FLAG_MEANING: Record<string, string> = {
  UNC: 'Unconscious',
  CONV: 'Convulsions',
  DRINK: 'Unable to drink / breastfeed',
  LETH: 'Lethargic',
  CHEST: 'Chest indrawing',
  BR: 'Fast breathing',
  SPO2: 'SpO2 < 90%',
  VOM: 'Persistent vomiting',
  TB: 'Presumptive TB (cough ≥ 14d)',
  FEV: 'Fever ≥ 38°C',
  WHZ: 'Wheeze',
  DEHY: 'Dehydration',
  RDTX: 'RDT invalid — repeat',
};

// Most urgent first: if the packet must be trimmed, the tail goes.
const FLAG_PRIORITY = ['UNC', 'CONV', 'DRINK', 'SPO2', 'CHEST', 'BR', 'LETH', 'VOM', 'TB', 'FEV', 'DEHY', 'WHZ', 'RDTX'];

export interface EncodeInput {
  caseCode: string; // 4 hex
  ageYears?: number;
  sex?: Sex;
  temperatureC?: number;
  coughType?: CoughType;
  coughDays?: number;
  rdt: RdtOutcome;
  level: TriageLevel;
  flags: string[];
  spo2?: number;
}

function encodeAge(age: number | undefined, sex: Sex = 'U'): string {
  if (age === undefined) return `NA${sex}`;
  if (age < 1) return `${Math.max(0, Math.round(age * 12))}m${sex}`;
  return `${Math.floor(age)}${sex}`;
}

function encodeCough(type: CoughType = 'NONE', days?: number): string {
  if (type === 'NONE') return 'N';
  return `${type === 'WET' ? 'W' : 'D'}${days ?? ''}`;
}

export function encodeReferral(i: EncodeInput): string {
  const rank = (f: string) => {
    const r = FLAG_PRIORITY.indexOf(f);
    return r < 0 ? FLAG_PRIORITY.length : r;
  };
  const flags = [...new Set(i.flags)].filter((f) => /^[A-Z0-9]+$/.test(f)).sort((a, b) => rank(a) - rank(b));
  const head = [
    PROTOCOL,
    `ID:${i.caseCode.toUpperCase().slice(0, 4)}`,
    `P:${encodeAge(i.ageYears, i.sex)}`,
    `T:${i.temperatureC === undefined ? 'NA' : i.temperatureC.toFixed(1)}`,
    `C:${encodeCough(i.coughType, i.coughDays)}`,
    `R:${RDT_CODE[i.rdt]}`,
    `L:${LEVEL_CODE[i.level]}`,
  ];
  const tail = i.spo2 !== undefined ? [`O:${Math.round(i.spo2)}`] : [];

  const build = (f: string[]) => {
    const body = [...head, ...(f.length ? [`DF:${f.join(',')}`] : []), ...tail].join('|');
    return `${body}|CHK:${crc8(body)}`;
  };

  let kept = flags;
  let out = build(kept);
  while (gsm7Length(out) > SMS_LIMIT && kept.length) {
    kept = kept.slice(0, -1);
    out = build(kept);
  }
  if (gsm7Length(out) > SMS_LIMIT || !isGsm7(out)) throw new Error('SMS packet exceeds GSM-7 single segment');
  return out;
}

export class SmsDecodeError extends Error {}

export function decodeReferral(payload: string): DecodedReferral {
  const raw = payload.trim();
  const parts = raw.split('|');
  if (parts[0] !== PROTOCOL) throw new SmsDecodeError(`Unknown protocol "${parts[0]}"`);
  const chkIdx = raw.lastIndexOf('|CHK:');
  if (chkIdx < 0) throw new SmsDecodeError('Missing checksum');
  const body = raw.slice(0, chkIdx);
  const checksum = raw.slice(chkIdx + 5).toUpperCase();

  const kv: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const at = p.indexOf(':');
    if (at > 0) kv[p.slice(0, at)] = p.slice(at + 1);
  }
  for (const k of ['ID', 'P', 'T', 'C', 'R', 'L']) if (!(k in kv)) throw new SmsDecodeError(`Missing field ${k}`);

  const pm = /^(NA|\d+)(m?)([MFU])$/.exec(kv.P);
  if (!pm) throw new SmsDecodeError(`Bad patient field "${kv.P}"`);
  const ageYears = pm[1] === 'NA' ? undefined : pm[2] ? Number(pm[1]) / 12 : Number(pm[1]);

  const cm = /^(N|[WD])(\d*)$/.exec(kv.C);
  if (!cm) throw new SmsDecodeError(`Bad cough field "${kv.C}"`);
  const coughType: CoughType = cm[1] === 'N' ? 'NONE' : cm[1] === 'W' ? 'WET' : 'DRY';

  const rdt = CODE_RDT[kv.R];
  const level = CODE_LEVEL[kv.L];
  if (!rdt) throw new SmsDecodeError(`Bad RDT field "${kv.R}"`);
  if (!level) throw new SmsDecodeError(`Bad level field "${kv.L}"`);

  return {
    version: PROTOCOL,
    caseCode: kv.ID,
    ageYears,
    sex: pm[3] as Sex,
    temperatureC: kv.T === 'NA' ? undefined : Number(kv.T),
    coughType,
    coughDays: cm[2] ? Number(cm[2]) : undefined,
    rdt,
    level,
    flags: kv.DF ? kv.DF.split(',').filter(Boolean) : [],
    spo2: kv.O ? Number(kv.O) : undefined,
    checksum,
    checksumValid: crc8(body) === checksum,
  };
}

/** One-line plain reading of a decoded packet, for hub cards and Gemini prompts. */
export function describeReferral(d: DecodedReferral): string {
  const age =
    d.ageYears === undefined ? 'age unknown' : d.ageYears < 1 ? `${Math.round(d.ageYears * 12)} months` : `${d.ageYears} y`;
  const sex = d.sex === 'F' ? 'female' : d.sex === 'M' ? 'male' : 'sex unknown';
  const cough = d.coughType === 'NONE' ? 'no cough' : `${d.coughType.toLowerCase()} cough${d.coughDays ? ` ${d.coughDays} days` : ''}`;
  const flags = d.flags.map((f) => FLAG_MEANING[f] ?? f).join(', ') || 'none';
  return `Case ${d.caseCode}: ${age} ${sex}, temp ${d.temperatureC ?? 'NA'}°C, ${cough}, malaria RDT ${d.rdt}, triage ${d.level}${
    d.spo2 !== undefined ? `, SpO2 ${d.spo2}%` : ''
  }. Danger flags: ${flags}.`;
}
