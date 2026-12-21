import { Router, type Request, type Response } from 'express';
import { consult, districtBrief, friendly, enrichReferral, GeminiUnavailable, health, transcribeNote, verifyRdt } from '../gemini';

export const geminiRouter = Router();

const wrap = (fn: (req: Request) => Promise<{ data: any; model: string; cached?: boolean }>) => async (req: Request, res: Response) => {
  const t0 = Date.now();
  try {
    const { data, model, cached } = await fn(req);
    console.log(`[gemini] ${req.path} ok · ${model}${cached ? ' · cached' : ''} · ${Date.now() - t0} ms`);
    res.json({ ...data, model, cached: !!cached, latencyMs: Date.now() - t0 });
  } catch (e: any) {
    const status =
      e?.status === 400 ? 400 : e instanceof GeminiUnavailable ? 503 : /quota|429|rate limit|exhausted/i.test(String(e?.message)) ? 429 : 502;
    console.error(`[gemini] ${req.path} failed:`, e?.message ?? e);
    res.status(status).json({ error: status === 400 ? String(e?.message) : friendly(String(e?.message ?? e)) });
  }
};

const need = (cond: unknown, msg: string) => {
  if (!cond) throw Object.assign(new Error(msg), { status: 400 });
};

export async function healthHandler(req: Request, res: Response) {
  res.json(await health(req.query.force === '1'));
}

geminiRouter.post(
  '/consult',
  wrap(async (req) => {
    const { transcript, audioBase64, audioMimeType, referralContext, patientLanguage } = req.body ?? {};
    need(transcript || audioBase64, 'transcript or audioBase64 is required');
    return consult({ transcript, audioBase64, audioMimeType, referralContext, patientLanguage });
  }),
);

geminiRouter.post(
  '/enrich-referral',
  wrap(async (req) => {
    const { smsPayload, decoded, voiceNote, triageRules } = req.body ?? {};
    need(typeof smsPayload === 'string', 'smsPayload is required');
    return enrichReferral({ smsPayload, decoded, voiceNote, triageRules });
  }),
);

geminiRouter.post(
  '/verify-rdt',
  wrap(async (req) => {
    const { imageBase64, mimeType, localOutcome, controlSide, localScores } = req.body ?? {};
    need(typeof imageBase64 === 'string' && imageBase64.length > 100, 'imageBase64 is required');
    return verifyRdt({ imageBase64: imageBase64.replace(/^data:[^;]+;base64,/, ''), mimeType, localOutcome, controlSide, localScores });
  }),
);

geminiRouter.post(
  '/district-brief',
  wrap(async (req) => {
    const cases = Array.isArray(req.body?.cases) ? req.body.cases.slice(0, 200).map(String) : [];
    need(cases.length, 'cases[] is required');
    return districtBrief({ cases });
  }),
);

geminiRouter.post(
  '/transcribe',
  wrap(async (req) => {
    const { audioBase64, mimeType, languageHint } = req.body ?? {};
    need(typeof audioBase64 === 'string' && audioBase64.length > 100, 'audioBase64 is required');
    return transcribeNote({ audioBase64, mimeType, languageHint });
  }),
);
