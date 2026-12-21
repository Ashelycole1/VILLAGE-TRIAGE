// The only file that touches @google/genai or GEMINI_API_KEY.
// Holds the client, model fallback, response cache, health probe and the Gemini touchpoints.

import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const KEY = process.env.GEMINI_API_KEY?.trim();
const configured = !!KEY && !/your_gemini_api_key/i.test(KEY);

// Preferred model first; if Google retires an id, the next one still works on demo day.
const CANDIDATES = [
  ...new Set(
    [process.env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-2.5-flash'].filter(Boolean) as string[],
  ),
];

const ai = configured ? new GoogleGenAI({ apiKey: KEY }) : null;
let activeModel: string = CANDIDATES[0];

export class GeminiUnavailable extends Error {
  status = 503;
}

function client(): GoogleGenAI {
  if (!ai) throw new GeminiUnavailable('GEMINI_API_KEY is not set on the server. Add it to .env and restart.');
  return ai;
}

const NET_ERR = /fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR|socket hang up|network/i;

/** Rural (and hackathon) links drop DNS and sockets; retry transient network failures with backoff. */
async function withNetRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e: any) {
      const msg = `${e?.message ?? e} ${e?.cause?.code ?? ''} ${e?.cause?.message ?? ''}`;
      if (i >= tries - 1 || !NET_ERR.test(msg)) {
        if (NET_ERR.test(msg)) throw new Error(`Network to Gemini failed after ${tries} tries (${e?.cause?.code ?? 'fetch failed'}). Check the internet connection.`);
        throw e;
      }
      await new Promise((r) => setTimeout(r, 800 * 2 ** i));
    }
  }
}

/** Turn raw Google error JSON into one sentence a nurse or judge can read. */
export function friendly(raw: string): string {
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) return 'Gemini daily free limit reached on every model. Add billing to the key or try again tomorrow.';
  if (/API key not valid|PERMISSION_DENIED|401|403/i.test(raw)) return 'The Gemini API key was rejected. Check GEMINI_API_KEY in .env.';
  if (/503|UNAVAILABLE|overloaded|high demand/i.test(raw)) return 'Gemini is busy right now. Try again in a minute.';
  if (/Network to Gemini/i.test(raw)) return raw;
  return `Gemini could not answer (${raw.replace(/\{.*$/s, '').slice(0, 120)}).`;
}

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

// ---- Response cache ---------------------------------------------------------------
// Identical requests (same audio, same photo, same packet) return the stored answer instantly.
// That keeps rehearsed demos fast and saves the small free-tier daily quota. GEMINI_CACHE=0 disables it.
const CACHE_FILE = path.resolve('server/data/gemini-cache.json');
const CACHE_ON = process.env.GEMINI_CACHE !== '0';
let cache: Record<string, { data: unknown; model: string; at: string }> = {};
try {
  cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
} catch {
  cache = {};
}
function saveCache() {
  const keys = Object.keys(cache);
  if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete cache[k];
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFile(CACHE_FILE, JSON.stringify(cache), () => {});
}

// Models that hit their daily quota are skipped for an hour instead of retried on every call.
const exhaustedUntil = new Map<string, number>();

export interface GeminiResult<T> {
  data: T;
  model: string;
  cached?: boolean;
}

async function generateJson<T>(parts: Part[], systemInstruction: string, responseSchema: Schema, temperature = 0.2): Promise<GeminiResult<T>> {
  const c = client();
  const key = createHash('sha256').update(JSON.stringify({ parts, systemInstruction, responseSchema, temperature })).digest('hex');
  if (CACHE_ON && cache[key]) return { data: cache[key].data as T, model: cache[key].model, cached: true };

  const tried: string[] = [];
  const now = Date.now();
  const order = [activeModel, ...CANDIDATES.filter((m) => m !== activeModel)];
  const usable = order.filter((m) => (exhaustedUntil.get(m) ?? 0) < now);
  for (const model of usable.length ? usable : order) {
    try {
      const res = await withNetRetry(() =>
        c.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: { systemInstruction, responseMimeType: 'application/json', responseSchema, temperature },
        }),
      );
      activeModel = model;
      const data = JSON.parse(res.text || '{}') as T;
      if (CACHE_ON) {
        cache[key] = { data, model, at: new Date().toISOString() };
        saveCache();
      }
      return { data, model };
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      tried.push(`${model}: ${msg.slice(0, 160)}`);
      console.warn(`[gemini] ${model} skipped: ${/"status":"(\w+)"/.exec(msg)?.[1] ?? msg.slice(0, 80)}`);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) exhaustedUntil.set(model, Date.now() + 60 * 60 * 1000);
      // Fall through on retired, overloaded or quota-exhausted models (free-tier quotas are per model). Auth errors are final.
      if (!/not found|404|not supported|unsupported|does not exist|503|UNAVAILABLE|overloaded|high demand|deprecated|shut ?down|429|RESOURCE_EXHAUSTED|quota/i.test(msg)) throw e;
    }
  }
  throw new Error(friendly(tried.join(' | ')));
}

// ---- Health ------------------------------------------------------------------

let lastHealth: { at: number; body: HealthBody } | null = null;
interface HealthBody {
  ok: boolean;
  configured: boolean;
  model: string;
  latencyMs?: number;
  error?: string;
}

export async function health(force = false): Promise<HealthBody> {
  if (!configured) return { ok: false, configured: false, model: activeModel, error: 'GEMINI_API_KEY missing' };
  if (!force && lastHealth && Date.now() - lastHealth.at < 60_000) return lastHealth.body;
  const t0 = Date.now();
  let body: HealthBody;
  try {
    // models.get checks key + model without spending generation quota.
    await withNetRetry(() => client().models.get({ model: activeModel }), 2);
    body = { ok: true, configured: true, model: activeModel, latencyMs: Date.now() - t0 };
  } catch (e: any) {
    body = { ok: false, configured: true, model: activeModel, error: friendly(String(e?.message ?? e)) };
  }
  lastHealth = { at: Date.now(), body };
  return body;
}

// ---- 1. Hospital doctor copilot ------------------------------------------------

const SAFETY = `You are a clinical documentation and decision-support copilot for clinicians in East African hospitals and referral facilities.
Hard rules:
- Never issue a final autonomous diagnosis or final prescription. Diagnostic ideas are "possible considerations". Medication ideas are "draft suggestions" for a licensed clinician to review.
- For every draft medication, list missingChecks: allergies, weight for paediatric dosing, pregnancy/breastfeeding status, renal/hepatic issues, interactions — whichever have NOT been documented in the conversation.
- Respect a linked community health worker (CHW) triage colour: never downgrade a RED urgent referral; if you disagree, say so in safetyFlags.
- Prefer WHO and national (e.g. Uganda Clinical Guidelines) first-line options and name the guideline.
- Do not invent vital signs, results or history that were not said. If something is unknown, say "not documented".
Return strict JSON matching the schema.`;

const consultSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    diarizedConversation: {
      type: Type.ARRAY,
      description: 'The full conversation, every turn, in order, cleaned of filler but not summarised.',
      items: {
        type: Type.OBJECT,
        properties: {
          speaker: { type: Type.STRING, enum: ['Doctor', 'Patient', 'Nurse', 'Caregiver', 'Other'] },
          text: { type: Type.STRING },
        },
        required: ['speaker', 'text'],
      },
    },
    soapNote: {
      type: Type.OBJECT,
      properties: {
        subjective: { type: Type.STRING },
        objective: { type: Type.STRING },
        assessment: { type: Type.STRING },
        plan: { type: Type.STRING },
      },
      required: ['subjective', 'objective', 'assessment', 'plan'],
    },
    possibleDifferentials: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          condition: { type: Type.STRING },
          rationale: { type: Type.STRING },
          urgency: { type: Type.STRING, enum: ['EMERGENT', 'URGENT', 'ROUTINE'] },
        },
        required: ['condition', 'rationale', 'urgency'],
      },
    },
    suggestedPrescriptions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          medicationOrAction: { type: Type.STRING, description: 'Drug + dose + route + frequency + duration, or a non-drug action.' },
          descriptionSuggestion: { type: Type.STRING, description: 'How to explain it to the patient.' },
          rationale: { type: Type.STRING },
          missingChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['medicationOrAction', 'descriptionSuggestion', 'rationale', 'missingChecks'],
      },
    },
    safetyFlags: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Red flags, contradictions, missing critical info.' },
    patientSummary: { type: Type.STRING, description: 'Plain-language discharge summary, 6th-grade reading level, second person.' },
    patientSummaryTranslated: { type: Type.STRING, description: 'The patient summary in the requested local language, or empty.' },
  },
  required: ['diarizedConversation', 'soapNote', 'possibleDifferentials', 'suggestedPrescriptions', 'safetyFlags', 'patientSummary'],
};

export async function consult(input: {
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  referralContext?: string;
  patientLanguage?: string;
}) {
  const parts: Part[] = [];
  const lang = input.patientLanguage && !/^english$/i.test(input.patientLanguage) ? input.patientLanguage : '';
  parts.push({
    text: [
      'Document this hospital doctor-patient consultation.',
      input.referralContext ? `Linked CHW field referral: ${input.referralContext}` : 'No linked CHW referral.',
      lang ? `Also translate the patient summary into ${lang} (patientSummaryTranslated).` : 'Leave patientSummaryTranslated empty.',
      input.audioBase64
        ? 'The encounter audio is attached: transcribe and diarize every turn from it. A rough transcript, if given, is only a hint.'
        : '',
      input.transcript ? `Transcript:\n${input.transcript}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
  });
  if (input.audioBase64) parts.push({ inlineData: { mimeType: input.audioMimeType || 'audio/wav', data: input.audioBase64 } });
  return generateJson<any>(parts, SAFETY, consultSchema);
}

// ---- 2 + 4. Voice-note cleanup and SMS referral expansion ----------------------

const enrichSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    cleanedTranscript: { type: Type.STRING },
    structuredSymptoms: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          symptom: { type: Type.STRING },
          present: { type: Type.BOOLEAN },
          detail: { type: Type.STRING },
        },
        required: ['symptom', 'present'],
      },
    },
    missedDetails: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Findings in the note the offline parser or SMS missed, or questions the referral doctor must ask.' },
    handoffBrief: { type: Type.STRING, description: 'Physician-ready referral handoff, SBAR style, <= 120 words.' },
    patientInstructions: { type: Type.STRING, description: 'Plain-language instructions for the caregiver while travelling to hospital.' },
    consistencyWithTriage: { type: Type.STRING, description: 'Does the evidence support the deterministic triage colour? Never downgrade RED.' },
  },
  required: ['cleanedTranscript', 'structuredSymptoms', 'missedDetails', 'handoffBrief', 'patientInstructions', 'consistencyWithTriage'],
};

export async function enrichReferral(input: { smsPayload: string; decoded?: string; voiceNote?: string; triageRules?: string[] }) {
  const sys = `You support community health workers (CHWs) using WHO iCCM/IMCI in rural East Africa.
You receive a compressed <=160-char SMS referral, its decoded meaning, the deterministic triage rules that fired, and a noisy offline Whisper Tiny transcript of the CHW's voice note.
Fix speech-recognition errors in medical terms (e.g. "malarious" -> "malaria", "chest in drawing" -> "chest indrawing"), keep the CHW's meaning, never invent findings.
The triage colour is computed by deterministic rules and is final in the field; you may only flag concerns. Return strict JSON.`;
  return generateJson<any>(
    [
      {
        text: `SMS packet: ${input.smsPayload}
Decoded: ${input.decoded ?? 'n/a'}
Triage rules fired: ${(input.triageRules ?? []).join('; ') || 'n/a'}
Raw Whisper Tiny voice note: """${input.voiceNote ?? '(none — SMS only)'}"""`,
      },
    ],
    sys,
    enrichSchema,
  );
}

// ---- 3. Multimodal RDT second opinion ------------------------------------------

const rdtSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    observedOutcome: { type: Type.STRING, enum: ['POSITIVE', 'NEGATIVE', 'INVALID', 'UNREADABLE'] },
    agreement: { type: Type.STRING, enum: ['AGREE', 'UNCERTAIN', 'DISAGREE'] },
    observedBands: { type: Type.STRING, description: 'What lines you see at C and T, and how strong.' },
    imageQuality: { type: Type.STRING, description: 'Lighting, glare, blur, framing.' },
    note: { type: Type.STRING, description: 'One sentence for the health worker, e.g. "Faint T line visible — positive, recheck at 20 min".' },
  },
  required: ['observedOutcome', 'agreement', 'observedBands', 'imageQuality', 'note'],
};

export async function verifyRdt(input: { imageBase64: string; mimeType?: string; localOutcome: string; controlSide?: string; localScores?: string }) {
  const sys = `You are a careful second reader of malaria rapid diagnostic test (RDT) cassettes (e.g. SD Bioline, CareStart).
Rules: any visible control (C) line plus ANY visible test (T) line, however faint, is POSITIVE. C only is NEGATIVE. No C line is INVALID regardless of T.
Judge only what is visible. If glare, blur or framing prevents a confident read, say UNCERTAIN and explain. Return strict JSON.`;
  return generateJson<any>(
    [
      {
        text: `The offline edge reader says: ${input.localOutcome}${input.localScores ? ` (${input.localScores})` : ''}.
The control line is expected on the ${input.controlSide ?? 'right'} side of this crop. Give an independent reading and state agreement with the edge reader.`,
      },
      { inlineData: { mimeType: input.mimeType || 'image/png', data: input.imageBase64 } },
    ],
    sys,
    rdtSchema,
    0,
  );
}

// ---- 5. District surveillance brief ------------------------------------------

const districtSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    headline: { type: Type.STRING, description: 'One sentence a district health officer reads first.' },
    alertLevel: { type: Type.STRING, enum: ['NORMAL', 'WATCH', 'ALERT'] },
    signals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { title: { type: Type.STRING }, evidence: { type: Type.STRING } },
        required: ['title', 'evidence'],
      },
    },
    actions: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Concrete next steps: stock, staffing, outreach.' },
  },
  required: ['headline', 'alertLevel', 'signals', 'actions'],
};

export async function districtBrief(input: { cases: string[] }) {
  const sys = `You are a district health surveillance analyst in East Africa. You receive de-identified referral summaries from community health workers.
Look for patterns: malaria positivity, severe pneumonia in under-5s, presumptive TB clusters, invalid tests (supply or training problem).
Be precise with counts, cite only what the data shows, and keep it short. If there is too little data, say so and use NORMAL. Return strict JSON.`;
  return generateJson<any>([{ text: `Referrals received (${input.cases.length}):\n${input.cases.map((c, i) => `${i + 1}. ${c}`).join('\n')}` }], sys, districtSchema);
}

// ---- 6. Local-language voice note -> English clinical text ----------------------

const transcribeSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    detectedLanguage: { type: Type.STRING },
    originalTranscript: { type: Type.STRING },
    englishTranscript: { type: Type.STRING, description: 'Faithful English translation in clinical wording, numbers as digits.' },
  },
  required: ['detectedLanguage', 'originalTranscript', 'englishTranscript'],
};

export async function transcribeNote(input: { audioBase64: string; mimeType?: string; languageHint?: string }) {
  const sys = `You transcribe community health worker voice notes recorded in rural East Africa. They may speak Luganda, Swahili, Runyankole, Acholi, Lusoga, English or a mix.
Transcribe faithfully, then translate to plain clinical English. Keep every number (age, temperature, days, breaths per minute). Never add findings. Return strict JSON.`;
  return generateJson<any>(
    [
      { text: `Expected language: ${input.languageHint || 'unknown'}.` },
      { inlineData: { mimeType: input.mimeType || 'audio/wav', data: input.audioBase64 } },
    ],
    sys,
    transcribeSchema,
    0,
  );
}

export const geminiInfo = () => ({ configured, model: activeModel, candidates: CANDIDATES });
