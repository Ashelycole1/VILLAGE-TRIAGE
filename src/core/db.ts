// IndexedDB (Dexie): everything the field needs survives with zero network.
import Dexie, { type EntityTable } from 'dexie';
import type { HospitalConsultation, SmsPacket, TriageCase } from './types';

export const db = new Dexie('villagetriage') as Dexie & {
  cases: EntityTable<TriageCase, 'id'>;
  sms_outbox: EntityTable<SmsPacket, 'id'>;
  consultations: EntityTable<HospitalConsultation, 'id'>;
};

db.version(1).stores({
  cases: 'id, code, createdAt, geminiStatus, triage.level',
  sms_outbox: 'id, caseId, status, createdAt',
  consultations: 'id, createdAt, linkedCaseId, geminiStatus',
});

export const uuid = () => crypto.randomUUID();

/** 4-hex short case code for SMS, derived from the uuid. */
export function shortCode(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return ((h >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}
