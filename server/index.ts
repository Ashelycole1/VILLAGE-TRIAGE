// Thin API proxy: keeps GEMINI_API_KEY server-side, serves the built PWA in production.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { geminiRouter, healthHandler } from './routes/gemini';
import { smsRouter } from './routes/sms';
import { geminiInfo } from './gemini';

const app = express();
app.use(express.json({ limit: '25mb' })); // encounter audio + RDT photos travel as base64
app.use(express.urlencoded({ extended: false }));

app.get('/api/health', (_req, res) => res.json({ ok: true, gemini: geminiInfo() }));
app.get('/api/health/gemini', healthHandler);
app.use('/api/gemini', geminiRouter);
app.use('/api/sms', smsRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));

const dist = path.resolve('dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => {
  const g = geminiInfo();
  console.log(`VillageTriage API on http://localhost:${port}  ·  Gemini ${g.configured ? `configured (${g.candidates.join(' → ')})` : 'NOT configured — set GEMINI_API_KEY in .env'}`);
});
