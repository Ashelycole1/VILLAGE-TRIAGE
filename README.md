# VillageTriage Audio

Offline-first triage for community health workers, with a Gemini-powered copilot for the hospital at the other end.

A health worker in a village with no Wi-Fi describes a sick child out loud, records the cough and photographs the malaria test. The phone transcribes the note, reads the test strip and assigns a triage colour, all on the device. It then packs the referral into one SMS of at most 160 characters. When the phone finds signal, the SMS reaches the hospital and Gemini turns it into a handoff brief for the doctor. In the consultation room, Gemini listens to the doctor and patient and drafts the full conversation, a SOAP note, possible differentials, draft prescriptions and a plain-language summary in the patient's language. Nothing is final until the doctor approves it.

## What runs where

| Step | Where | How |
| --- | --- | --- |
| Voice note → text | Device, offline | Whisper Tiny (`Xenova/whisper-tiny.en`, ONNX) in a Web Worker via Transformers.js, WebGPU or WASM |
| Symptom extraction | Device, offline | Regex/keyword parser with negation handling (`src/core/symptomParser.ts`) |
| Cough check | Device, offline | Energy-burst detector + FFT low-band wet/dry proxy (`src/core/coughDetector.ts`) |
| Malaria RDT reading | Device, offline | Canvas chroma profile, C/T peak detection, blur/light/glare gate (`src/core/rdtVision.ts`) |
| Triage colour | Device, offline | Deterministic iCCM/IMCI tree (`src/core/triageTree.ts`), never overridden by AI |
| Referral SMS | Device, offline | ≤160-septet GSM-7 packet with CRC-8 (`src/core/smsCodec.ts`), queued in IndexedDB |
| Signal returns | Device → server | Outbox bursts to `/api/sms/burst`; pending Gemini work runs automatically |
| **Gemini 1** — hospital copilot | Server | `/api/gemini/consult`: encounter **audio** + transcript → diarized conversation, SOAP, differentials, draft Rx with missing safety checks, patient summary + translation |
| **Gemini 2** — voice-note cleanup | Server | `/api/sms/burst` → structured symptoms, missed details |
| **Gemini 3** — RDT second opinion | Server | `/api/gemini/verify-rdt`: the strip photo → AGREE / UNCERTAIN / DISAGREE |
| **Gemini 4** — SMS expansion | Server | The packet + rules → SBAR handoff brief + caregiver instructions |
| **Gemini 5** — district outbreak watch | Server | `/api/gemini/district-brief`: all referrals → NORMAL/WATCH/ALERT, signals, actions |
| **Gemini 6** — local-language voice notes | Server | `/api/gemini/transcribe`: Luganda/Swahili/… audio → English clinical text |

Three separate apps share one install: **Health Worker** (`#/chw`, phone-first 5-step wizard, bottom tabs, read-aloud), **Referral Hub** (`#/hub`, desktop dashboard with KPIs and filters) and **Doctor** (`#/doctor`). `#/` is the role picker.

Gemini answers are cached on the server (`server/data/gemini-cache.json`), so repeating the same request is instant and costs no quota. Set `GEMINI_CACHE=0` to turn this off. The hub's **Load sample day** adds 14 referrals from five villages without calling Gemini.

Free-tier keys have small per-model daily quotas (20/day on the newest Flash). The server falls back model by model on quota, overload or retirement. The health pill uses `models.get`, so it costs no quota.

`GEMINI_API_KEY` never leaves the server (`server/gemini.ts` is the only file that imports `@google/genai`).

## Run it

```bash
npm install
cp .env.example .env        # then paste your key from https://aistudio.google.com/apikey
npm run dev                 # web on http://localhost:5173, API on :8787
npm run dev:phone           # same, but HTTPS on your Wi-Fi so a phone can use the mic and camera
```

On the phone, open `https://<laptop-ip>:5173/#/chw` and accept the certificate warning once. Phones only allow the microphone and camera on HTTPS pages.

Other commands:

```bash
npm test                    # 49 unit tests: triage tree, SMS codec, parser, RDT vision, cough detector
npm run build               # typecheck + production PWA build
npm start                   # serve dist/ + API from one Node process on :8787
npm run qa:smoke            # headless Chrome walkthrough of the whole demo, screenshots in qa-shots/
npm run qa:whisper          # transcribes the demo audio with real on-device Whisper
npm run qa:rdt              # edge RDT reader on all four demo cassettes
```

`GEMINI_MODEL` defaults to `gemini-flash-latest`. If Google retires a model id, the server falls back to `gemini-2.5-flash` on its own. The top bar's **Gemini API Live** pill shows which model answered and how fast.

## The 3-minute demo

1. **Village CHW → airplane mode.** Click **Online** in the top bar to switch to ✈ Airplane mode.
2. **▶ Demo nurse note.** Whisper Tiny transcribes the recorded note on the device. Age, temperature, cough and chest indrawing fill in.
3. **▶ Demo wet cough**, then the **positive** demo strip. The edge reader marks C and T.
4. The panel turns **RED · URGENT REFERRAL**. Click **Save case & queue SMS** and the packet waits in the outbox.
5. **Signal returns.** Switch airplane mode off. The outbox bursts, Gemini Vision checks the strip, and the referral brief appears.
6. **SMS Receiving Hub.** The RED case is pinned at the top with CRC ✓ and the Gemini handoff. Click **Open in Hospital Copilot**.
7. **▶ Demo consultation → Generate with Gemini.** You get the speaker-labelled conversation, the SOAP note, possible differentials, draft prescriptions to **Approve / Edit / Dismiss**, and a Luganda patient summary. **Sign note** stays locked until every draft has been reviewed.

To show it isn't staged, try the hub's **Receive SMS** box. Paste a packet and change one character: the CRC turns ✕.

The demo audio in `public/demo/` was synthesised offline with Windows SAPI. The scripts are in `src/data/demoCases.ts`.

## Safety rules (enforced in code)

- Triage colour comes only from `triageTree.ts`. Gemini may flag a disagreement, but it cannot change the colour.
- Every Gemini hospital output is labelled draft. Prescriptions carry `missingChecks` (allergies, weight, pregnancy…), and the note can't be signed while any draft is still open.
- Offline capture never depends on the network: IndexedDB via Dexie, a precached PWA and a cached Whisper model.

## Layout

```
server/            Express proxy: gemini.ts (SDK + model fallback), routes/gemini.ts, routes/sms.ts (hub + SSE)
src/core/          pure, tested logic: types, triageTree, smsCodec, symptomParser, rdtVision, coughDetector, db
src/lib/           audio, whisper client, net (offline switch), sync engine, cassette renderer
src/workers/       whisperWorker.ts
src/components/    StatusBar, ChwTriageView, VoiceCapture, CoughCheck, RdtScanner, SymptomEditor,
                   ReferralSlipCard, SmsHubView, HospitalCopilotView, SyncToast
docs/              DESIGN.md (original spec), adr/
```

The stage script and judge Q&A are in `docs/PITCH.md`. **Roadmap:** MedGemma on the phone for offline reasoning, an Africa's Talking SMS gateway on `/api/sms/inbound`, DHIS2 sync, and a field pilot.

See `GLOSSARY.md` for terms and `docs/adr/` for the decisions behind the design.
