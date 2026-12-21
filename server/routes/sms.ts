// SMS Receiving Hub: accepts compressed referral packets (app burst or a real
// SMS gateway webhook), verifies CRC-8, decodes, stores, streams to hub screens,
// then asks Gemini to expand each packet into a physician handoff brief.

import { Router, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { decodeReferral, describeReferral, encodeReferral, type EncodeInput } from '../../src/core/smsCodec';
import type { DecodedReferral } from '../../src/core/types';
import { enrichReferral, friendly, geminiInfo } from '../gemini';

export interface HubRecord {
  id: string;
  payload: string;
  receivedAt: string;
  channel: 'APP_BURST' | 'SMS_GATEWAY';
  from?: string;
  decoded?: DecodedReferral;
  summary?: string;
  error?: string;
  voiceNote?: string;
  triageRules?: string[];
  enrichment?: any;
  enrichmentStatus: 'PENDING' | 'DONE' | 'ERROR' | 'SKIPPED';
  enrichmentError?: string;
}

const FILE = path.resolve('server/data/hub.json');
let inbox: HubRecord[] = [];
try {
  inbox = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  inbox = [];
}
let saveTimer: NodeJS.Timeout | null = null;
const save = () => {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(inbox.slice(0, 500), null, 1));
  }, 200);
};

const clients = new Set<Response>();
const broadcast = (event: string, data: unknown) => {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(msg);
};

async function enrich(rec: HubRecord) {
  if (!rec.decoded || !geminiInfo().configured) {
    rec.enrichmentStatus = 'SKIPPED';
    rec.enrichmentError = rec.decoded ? 'Gemini not configured' : 'Undecodable packet';
    return;
  }
  try {
    const { data, model, cached } = await enrichReferral({
      smsPayload: rec.payload,
      decoded: rec.summary,
      voiceNote: rec.voiceNote,
      triageRules: rec.triageRules,
    });
    rec.enrichment = { ...data, model, cached };
    rec.enrichmentStatus = 'DONE';
  } catch (e: any) {
    rec.enrichmentStatus = 'ERROR';
    rec.enrichmentError = friendly(String(e?.message ?? e));
  }
  save();
  broadcast('update', rec);
}

function receive(payload: string, channel: HubRecord['channel'], extra: Partial<HubRecord> = {}, withGemini = true): HubRecord {
  const rec: HubRecord = {
    id: randomUUID(),
    payload: payload.trim(),
    receivedAt: new Date().toISOString(),
    channel,
    enrichmentStatus: 'PENDING',
    ...extra,
  };
  try {
    rec.decoded = decodeReferral(rec.payload);
    rec.summary = describeReferral(rec.decoded);
    if (!rec.decoded.checksumValid) rec.error = 'CRC-8 checksum mismatch — packet corrupted in transit, ask CHW to resend';
  } catch (e: any) {
    rec.error = String(e?.message ?? e);
  }
  // A resend of the same case replaces the older record.
  inbox = inbox.filter((r) => !(rec.decoded && r.decoded?.caseCode === rec.decoded.caseCode && r.payload === rec.payload));
  inbox.unshift(rec);
  save();
  broadcast('packet', rec);
  if (withGemini) void enrich(rec);
  else {
    rec.enrichmentStatus = 'SKIPPED';
    rec.enrichmentError = 'Sample data: open the case and press Try again to run Gemini on it.';
  }
  return rec;
}

export const smsRouter = Router();

/** App outbox burst. Body: { packets: [{ payload, voiceNote?, triageRules? }] } */
smsRouter.post('/burst', (req, res) => {
  const packets = Array.isArray(req.body?.packets) ? req.body.packets : [];
  if (!packets.length) return res.status(400).json({ error: 'packets[] required' });
  const results = packets.map((p: any) => {
    const r = receive(String(p.payload ?? ''), 'APP_BURST', {
      voiceNote: typeof p.voiceNote === 'string' ? p.voiceNote.slice(0, 4000) : undefined,
      triageRules: Array.isArray(p.triageRules) ? p.triageRules.slice(0, 20).map(String) : undefined,
    });
    return { id: r.id, payload: r.payload, ok: !r.error, error: r.error, caseCode: r.decoded?.caseCode };
  });
  res.json({ received: results.length, results });
});

/** SMS gateway webhook (Africa's Talking / Twilio style form fields). */
smsRouter.post('/inbound', (req, res) => {
  const text = req.body?.text ?? req.body?.Body;
  if (!text) return res.status(400).json({ error: 'text required' });
  const r = receive(String(text), 'SMS_GATEWAY', { from: req.body?.from ?? req.body?.From });
  res.json({ ok: !r.error, id: r.id, error: r.error });
});

smsRouter.get('/inbox', (_req, res) => res.json(inbox));

/** A realistic morning of referrals from five villages, for the district dashboard. No Gemini calls. */
const SAMPLE: (Omit<EncodeInput, 'caseCode'> & { from: string; minsAgo: number })[] = [
  { from: 'CHW Kasese-Bwera', minsAgo: 12, ageYears: 2, sex: 'M', temperatureC: 39.8, coughType: 'NONE', rdt: 'POSITIVE', level: 'RED', flags: ['CONV', 'FEV'] },
  { from: 'CHW Kasese-Bwera', minsAgo: 31, ageYears: 3, sex: 'F', temperatureC: 39.6, coughType: 'DRY', coughDays: 2, rdt: 'POSITIVE', level: 'RED', flags: ['FEV'] },
  { from: 'CHW Kasese-Bwera', minsAgo: 48, ageYears: 4, sex: 'M', temperatureC: 38.9, coughType: 'NONE', rdt: 'POSITIVE', level: 'YELLOW', flags: ['FEV'] },
  { from: 'CHW Kasese-Bwera', minsAgo: 66, ageYears: 1, sex: 'F', temperatureC: 39.1, coughType: 'NONE', rdt: 'POSITIVE', level: 'RED', flags: ['LETH', 'FEV'] },
  { from: 'CHW Kasese-Mpondwe', minsAgo: 80, ageYears: 0.75, sex: 'M', temperatureC: 38.2, coughType: 'WET', coughDays: 4, rdt: 'NEGATIVE', level: 'RED', flags: ['CHEST', 'BR', 'FEV'], spo2: 88 },
  { from: 'CHW Kasese-Mpondwe', minsAgo: 95, ageYears: 26, sex: 'F', temperatureC: 38.4, coughType: 'NONE', rdt: 'POSITIVE', level: 'YELLOW', flags: ['FEV'] },
  { from: 'CHW Bundibugyo-Nyahuka', minsAgo: 110, ageYears: 7, sex: 'M', temperatureC: 37.0, coughType: 'DRY', coughDays: 2, rdt: 'NEGATIVE', level: 'GREEN', flags: [] },
  { from: 'CHW Bundibugyo-Nyahuka', minsAgo: 125, ageYears: 5, sex: 'F', temperatureC: 38.7, coughType: 'NONE', rdt: 'INVALID', level: 'YELLOW', flags: ['RDTX', 'FEV'] },
  { from: 'CHW Bundibugyo-Nyahuka', minsAgo: 140, ageYears: 9, sex: 'M', temperatureC: 38.5, coughType: 'NONE', rdt: 'INVALID', level: 'YELLOW', flags: ['RDTX', 'FEV'] },
  { from: 'CHW Bundibugyo-Nyahuka', minsAgo: 150, ageYears: 30, sex: 'F', temperatureC: 38.1, coughType: 'NONE', rdt: 'INVALID', level: 'YELLOW', flags: ['RDTX', 'FEV'] },
  { from: 'CHW Ntoroko-Kanara', minsAgo: 170, ageYears: 45, sex: 'M', temperatureC: 37.8, coughType: 'WET', coughDays: 21, rdt: 'UNTESTED', level: 'RED', flags: ['TB'] },
  { from: 'CHW Ntoroko-Kanara', minsAgo: 185, ageYears: 38, sex: 'F', temperatureC: 37.6, coughType: 'WET', coughDays: 18, rdt: 'UNTESTED', level: 'RED', flags: ['TB'] },
  { from: 'CHW Ntoroko-Kanara', minsAgo: 200, ageYears: 12, sex: 'M', temperatureC: 36.9, coughType: 'DRY', coughDays: 3, rdt: 'NEGATIVE', level: 'GREEN', flags: [] },
  { from: 'CHW Kasese-Bwera', minsAgo: 215, ageYears: 6, sex: 'F', temperatureC: 39.0, coughType: 'NONE', rdt: 'POSITIVE', level: 'YELLOW', flags: ['FEV'] },
];

smsRouter.post('/seed', (_req, res) => {
  const now = Date.now();
  for (const [i, s] of [...SAMPLE].reverse().entries()) {
    const { from, minsAgo, ...enc } = s;
    const caseCode = (0xa000 + i * 997).toString(16).slice(-4).toUpperCase();
    const rec = receive(encodeReferral({ ...enc, caseCode }), 'SMS_GATEWAY', { from }, false);
    rec.receivedAt = new Date(now - minsAgo * 60_000).toISOString();
  }
  save();
  broadcast('reset', {});
  res.json({ ok: true, added: SAMPLE.length });
});

smsRouter.get('/inbox/case/:code', (req, res) => {
  const r = inbox.find((x) => x.decoded?.caseCode === req.params.code.toUpperCase());
  r ? res.json(r) : res.status(404).json({ error: 'not found' });
});

smsRouter.post('/inbox/:id/retry', (req, res) => {
  const r = inbox.find((x) => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  r.enrichmentStatus = 'PENDING';
  broadcast('update', r);
  void enrich(r);
  res.json({ ok: true });
});

smsRouter.delete('/inbox', (_req, res) => {
  inbox = [];
  save();
  broadcast('reset', {});
  res.json({ ok: true });
});

smsRouter.get('/stream', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write(`event: hello\ndata: {}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
});
