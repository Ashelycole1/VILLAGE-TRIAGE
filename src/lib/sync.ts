// Signal-return engine: drain the SMS outbox, then run the Gemini enrichment
// that was deferred while offline (RDT second opinion, referral brief, consults).
import { useSyncExternalStore } from 'react';
import { db } from '../core/db';
import type { HospitalConsultation, TriageCase } from '../core/types';
import { api, isOnline, subscribeNet } from './net';

export interface SyncState {
  running: boolean;
  log: { at: string; msg: string; tone: 'info' | 'ok' | 'err' }[];
}
let state: SyncState = { running: false, log: [] };
const subs = new Set<() => void>();
const set = (s: Partial<SyncState>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};
const log = (msg: string, tone: SyncState['log'][number]['tone'] = 'info') =>
  set({ log: [{ at: new Date().toLocaleTimeString(), msg, tone }, ...state.log].slice(0, 30) });

export const useSync = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);

export async function burstOutbox(): Promise<number> {
  const queued = await db.sms_outbox.where('status').anyOf('QUEUED', 'FAILED').sortBy('createdAt');
  if (!queued.length) return 0;
  const cases = await db.cases.bulkGet(queued.map((p) => p.caseId));
  try {
    const res = await api<{ results: { ok: boolean; error?: string; payload: string }[] }>('/api/sms/burst', {
      packets: queued.map((p, i) => ({
        payload: p.payload,
        voiceNote: cases[i]?.symptoms.rawVoiceNote,
        triageRules: cases[i]?.triage.matches.map((m) => `${m.level}: ${m.label}`),
      })),
    });
    const now = new Date().toISOString();
    await db.transaction('rw', db.sms_outbox, async () => {
      for (let i = 0; i < queued.length; i++) {
        const r = res.results[i];
        await db.sms_outbox.update(queued[i].id, r?.ok ? { status: 'SENT', sentAt: now, error: undefined } : { status: 'FAILED', error: r?.error ?? 'rejected' });
      }
    });
    log(`Sent ${queued.length} referral${queued.length > 1 ? 's' : ''} to the hospital by SMS`, 'ok');
    return queued.length;
  } catch (e: any) {
    log(`SMS burst failed: ${e.message}`, 'err');
    return 0;
  }
}

async function verifyRdt(c: TriageCase) {
  if (!c.rdt || !c.rdtImageDataUrl || c.rdt.geminiVerification) return;
  const v = await api('/api/gemini/verify-rdt', {
    imageBase64: c.rdtImageDataUrl,
    mimeType: c.rdtImageDataUrl.slice(5, c.rdtImageDataUrl.indexOf(';')) || 'image/png',
    localOutcome: c.rdt.outcome,
    localScores: `C score ${c.rdt.controlPeakScore}, T score ${c.rdt.testPeakScore}${c.rdt.faintTestLine ? ', faint T' : ''}`,
  });
  await db.cases.update(c.id, { rdt: { ...c.rdt, geminiVerification: { ...v } } });
  log(`Gemini checked the test photo: ${v.agreement === 'AGREE' ? 'agrees' : v.agreement.toLowerCase()} (case ${c.code})`, v.agreement === 'AGREE' ? 'ok' : 'err');
}

/** The hub enriches each packet server-side (one Gemini call); the CHW device picks the result up. */
async function pullEnrichment(c: TriageCase) {
  for (let i = 0; i < 40; i++) {
    const rec = await api<any>(`/api/sms/inbox/case/${c.code}`).catch(() => null);
    if (rec?.enrichmentStatus === 'DONE') {
      await db.cases.update(c.id, { enrichment: rec.enrichment, geminiStatus: 'DONE', geminiError: undefined });
      log(`Doctor's handoff ready for case ${c.code}`, 'ok');
      return;
    }
    if (rec?.enrichmentStatus === 'ERROR' || rec?.enrichmentStatus === 'SKIPPED') {
      throw new Error(rec.enrichmentError ?? 'enrichment failed');
    }
    await new Promise((r) => setTimeout(r, 1500));
    if (!isOnline()) throw new Error('went offline');
  }
  throw new Error('timed out waiting for Gemini');
}

async function enrichCase(c: TriageCase) {
  try {
    await Promise.all([verifyRdt(c).catch((e) => log(`RDT check ${c.code}: ${e.message}`, 'err')), pullEnrichment(c)]);
  } catch (e: any) {
    await db.cases.update(c.id, { geminiStatus: 'ERROR', geminiError: e.message });
    log(`Gemini enrichment ${c.code}: ${e.message}`, 'err');
  }
}

export async function runConsult(c: HospitalConsultation) {
  const audioBase64 = c.audioWavBase64;
  await db.consultations.update(c.id, { geminiStatus: 'PENDING', geminiError: undefined });
  try {
    const r = await api<any>('/api/gemini/consult', {
      transcript: c.rawTranscript || undefined,
      audioBase64,
      audioMimeType: audioBase64 ? 'audio/wav' : undefined,
      referralContext: c.linkedReferral,
      patientLanguage: c.patientLanguage,
    });
    await db.consultations.update(c.id, {
      diarizedConversation: r.diarizedConversation,
      soapNote: r.soapNote,
      possibleDifferentials: r.possibleDifferentials,
      suggestedPrescriptions: (r.suggestedPrescriptions ?? []).map((p: any) => ({ ...p, clinicianApproved: false, status: 'DRAFT' })),
      safetyFlags: r.safetyFlags,
      patientSummary: r.patientSummary,
      patientSummaryTranslated: r.patientSummaryTranslated || undefined,
      geminiModelUsed: r.model,
      geminiCached: !!r.cached,
      geminiLatencyMs: r.latencyMs,
      geminiStatus: 'DONE',
    });
    log(`Consultation note ready (${(r.latencyMs / 1000).toFixed(1)} s)`, 'ok');
  } catch (e: any) {
    await db.consultations.update(c.id, { geminiStatus: e.message.startsWith('Offline') ? 'PENDING' : 'ERROR', geminiError: e.message });
    throw e;
  }
}

export async function syncNow() {
  if (state.running || !isOnline()) return;
  set({ running: true });
  try {
    await burstOutbox();
    const pendingCases = await db.cases.where('geminiStatus').anyOf('PENDING', 'ERROR').toArray();
    await Promise.all(pendingCases.map(enrichCase));
    const pendingConsults = await db.consultations.where('geminiStatus').equals('PENDING').toArray();
    for (const c of pendingConsults) await runConsult(c).catch((e) => log(`Consult sync: ${e.message}`, 'err'));
  } finally {
    set({ running: false });
  }
}

let wasOnline = isOnline();
subscribeNet(() => {
  const now = isOnline();
  if (now && !wasOnline) {
    log('Signal is back. Sending now.', 'info');
    void syncNow();
  }
  if (!now && wasOnline) log('No signal. Keep working, referrals will wait on the phone.', 'info');
  wasOnline = now;
});
