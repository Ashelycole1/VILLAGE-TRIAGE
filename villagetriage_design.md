# VillageTriage Audio — Hackathon Design & Engineering Document

**Version:** 1.1 (**Gemini-Core Edition**)  
**Target Build Date:** Monday, December 21, 2026 (Prep: Sunday, December 20, 2026)  
**Audience:** Human team + AI coding agents (Claude Code, Codex, Cursor)  
**Primary Goal:** Ship a working, demo-ready **offline-first rural triage companion** AND **Gemini-powered hospital doctor-patient copilot** combining on-device Whisper Tiny, deterministic clinical triage rules, lightweight RDT strip vision, compressed SMS bursts, and **mandatory live Gemini API intelligence**.

## 1. Executive Summary & Problem Statement

Rural Community Health Workers (CHWs) and overburdened clinics operate with long patient queues, complex clinical triage protocols, intermittent electricity, and zero reliable Wi-Fi. Meanwhile, doctors in referral hospitals spend substantial consultation time manually documenting patient conversations and drafting referral notes and prescriptions.

**VillageTriage Audio** unites edge resilience with **first-class Gemini AI** in one platform:

1. **Village CHW Mode (Offline-First Capture + Gemini Sync Intelligence):** A rugged, sunlight-readable tablet/phone PWA that captures cough audio, transcribes nurse voice notes locally with Whisper Tiny, reads a photo of a rapid diagnostic test strip (e.g., Malaria RDT) via lightweight edge computer vision, runs a **deterministic color-coded triage decision tree** (GREEN / YELLOW / RED), generates a **referral slip**, and queues a **compressed single-segment SMS payload (<= 160 GSM-7 characters)**. The moment signal returns, **Gemini** automatically refines the raw Whisper transcript, performs a **multimodal RDT strip second-opinion check**, and expands the compressed SMS into a **physician-ready referral briefing**.
2. **Hospital Consultation Mode (Gemini-Powered Doctor Copilot — Mandatory Core):** A clinician-facing workspace where doctors and patients converse naturally. **Gemini API (`@google/genai`)** is required here to transform the raw encounter recording/transcript into:
   - The **full documented, speaker-labeled conversation** (Doctor / Patient / Nurse)
   - A **structured SOAP clinical note** (Subjective, Objective, Assessment, Plan)
   - **Possible differential considerations** and **possible prescription/description suggestions** (clinician-in-the-loop drafts with rationale, missing-safety checks, and Approve/Edit/Dismiss controls)
   - A **patient-friendly discharge summary** in plain language (plus optional local-language translation for patient handoff)

### Where Gemini Is Mandatory (4 Live Touchpoints)

| Touchpoint | Input | Gemini Output | Judge-Visible Impact |
| :--- | :--- | :--- | :--- |
| **1. Hospital Doctor Copilot** | Full doctor-patient conversation + linked CHW referral | Diarized conversation doc, SOAP note, possible differentials, draft prescription & description suggestions | Saves doctors minutes of charting per patient while keeping clinician approval mandatory. |
| **2. Voice-Note Cleanup & Structuring** | Noisy offline Whisper Tiny transcript | Cleaned medical terminology + strict structured JSON symptoms (flags missed details) | Turns messy accented/field speech into clean EHR-ready records. |
| **3. Multimodal RDT Second Opinion** | RDT cassette photo + local Canvas reading | Visual verification (`AGREE` / `UNCERTAIN — RECHECK`), faint-line alert, lighting/blur comment | Catches faint malaria test lines or glare errors from rural smartphone cameras. |
| **4. SMS Referral Expansion & Patient Summary** | Compressed `<= 160`-char SMS burst + triage rule matches | Full human-readable hospital intake brief + plain-language patient care instructions | Bridges ultra-low-bandwidth field clinics directly to referral physicians. |

### Demo Hook (The "Judges Remember This" Moment)

1. **Offline Village Capture:** Toggle Airplane Mode ON. Nurse speaks naturally about a febrile coughing child and uploads a positive malaria RDT strip photo. On-device Whisper Tiny transcribes locally, the edge detector marks `C` + `T` lines (`POSITIVE`), the deterministic tree flashes **RED — Urgent Referral**, and a compressed SMS packet queues offline (`VT1|ID:8F2A|P:4F|T:39.2|C:W7|R:P|L:RED|DF:CHEST,FEV|CHK:A4`).
2. **Signal Return -> Live Gemini Burst:** Toggle signal back ON. The SMS bursts to the Hospital Hub and **live Gemini API** immediately: (a) double-checks the RDT photo with Gemini Vision, (b) cleans the raw Whisper transcript, and (c) expands the 62-char SMS into a crisp referral handoff brief.
3. **Hospital Doctor Copilot (Live Gemini):** Open the case in Hospital Mode, run a short doctor-patient dialogue, and hit **Generate with Gemini**. In seconds, judges see the **complete documented conversation**, **SOAP note**, and **draft prescription & description suggestions** ready for doctor sign-off.

## 2. Mandatory Engineering Workflow & Reference Repositories

Every phase of design, coding, review, verification, and documentation follows the five core workflow repositories below.

### 2.1 Core Agent & Engineering Workflow Repos

| Repository | URL | Role in VillageTriage Build |
| :--- | :--- | :--- |
| **gstack** | https://github.com/garrytan/gstack | Delivery loop for Claude Code: `/office-hours` (sharpen problem & wedge), `/plan-ceo-review`, `/plan-eng-review`, `/plan-design-review` (pressure-test architecture & UX before coding), `/review` (regression/risk checks), `/qa` (browser QA), `/ship` (release checklist), `/retro`. |
| **pstack** | https://github.com/backnotprop/pstack | Rigorous AI-assisted engineering: run `/setup-pstack` and `/poteto-mode` to enforce small ordered commits, fearless subagent parallelism, fewer/higher-quality lines of code, and verification-first delivery. |
| **mattpocock/skills** | https://github.com/mattpocock/skills | Repo-level discipline: `/setup-matt-pocock-skills` writes `docs/agents/` configs; `grill-with-docs` builds `GLOSSARY.md` + ADRs; `to-spec` & `to-tickets` split work into tracer-bullet tickets with blocking edges; `implement` / `implement-spec` runs TDD + code review. |
| **karpathy/llm.c** | https://github.com/karpathy/llm.c | Systems philosophy: minimal bloat, clean single-file reference implementations, zero unnecessary heavy dependencies, CPU-first efficiency so offline inference runs reliably on low-end tablets and phones. |
| **storytold/craft-anything** | https://github.com/storytold/craft-anything | Verification loop (`Study -> Build -> Check -> Ready`) and CLI/MCP inspection discipline (`craft-anything-cli`) to verify layout, responsiveness, and behavior against the spec before shipping. |

### 2.2 Technical Domain Reference Repos

| Domain | Repository | Verified URL | How to Reference It |
| :--- | :--- | :--- | :--- |
| **Gemini JS/TS SDK (Required)** | `googleapis/js-genai` | https://github.com/googleapis/js-genai | Official `@google/genai` SDK (`GoogleGenAI` client, `interactions.create()` / `models.generateContent()`). **Never** use deprecated `@google/generative-ai`. |
| **Gemini Python SDK (Alt)** | `googleapis/python-genai` | https://github.com/googleapis/python-genai | Official `google-genai` SDK if using a Python backend microservice (never use deprecated `google-generativeai`). |
| **On-Device Whisper (C++)** | `ggml-org/whisper.cpp` | https://github.com/ggml-org/whisper.cpp | Quantized Whisper Tiny ggml models, CPU/WASM/NEON/Core ML optimizations for edge STT. |
| **On-Device Whisper (React Native)** | `mybigday/whisper.rn` | https://github.com/mybigday/whisper.rn | Post-hackathon native Android/iOS binding of `whisper.cpp` with Silero VAD and streaming `RealtimeTranscriber`. |
| **Malaria RDT Vision (OpenCV)** | `cjpark87/rdt-scan` | https://github.com/cjpark87/rdt-scan | Real-time blur/lighting quality checking, single-template feature matching, and line interpretation for SD Bioline / CareStart Malaria RDTs (BSD-3-Clause). |
| **Malaria RDT Capture** | `medic/rdt-capture` | https://github.com/medic/rdt-capture | Reference mobile capture UX and OpenCV/ML pipeline built for community health innovation networks. |
| **Offline Digital Health & SMS** | `medic/cht-core` | https://github.com/medic/cht-core | Offline-first Community Health Toolkit architecture, local DB sync patterns, and SMS gateway message-state conventions. |
| **Edge Cough Detection** | `esl-epfl/edge-ai-cough-count` | https://github.com/esl-epfl/edge-ai-cough-count | Public multimodal cough counting dataset and event-based evaluation scripts for edge AI. |
| **Privacy-Preserving Cough AI** | `esl-epfl/Cough-E` | https://github.com/esl-epfl/Cough-E | Reference multimodal, privacy-preserving edge cough detection algorithm. |
| **Cough Classification** | `jibrilhemdi/Cough-Sound-Classification` | https://github.com/jibrilhemdi/Cough-Sound-Classification | Baseline Librosa/spectrogram wet-vs-dry cough classification reference. |

## 3. System Architecture & Data Flow

Build a **Progressive Web App (PWA)** backed by a thin **Express/Node.js API proxy** that holds `GEMINI_API_KEY` securely. Keep every module small, readable, and dependency-light (`karpathy/llm.c` ethos).

### 3.1 Recommended Hackathon Stack (1-Day Build)

| Layer | Choice | Why It Wins for a 1-Day Hackathon |
| :--- | :--- | :--- |
| **Frontend + PWA** | React + Vite + TypeScript + Tailwind CSS | Fast hot reload, native PWA service worker (`vite-plugin-pwa`), responsive phone/tablet + hospital desktop layout. |
| **Offline Storage** | IndexedDB (via `dexie`) | Stores patient cases, voice transcripts, RDT results, SMS burst queue, and hospital encounters locally with zero Wi-Fi. |
| **On-Device STT** | Transformers.js (`Xenova/whisper-tiny.en` ONNX, ~78 MB quantized) in a Web Worker | Runs 100% in the browser via WebAssembly/WebGPU with zero server dependency. Pair with sample audio buttons for fast live demos. |
| **Cough Screening** | Web Audio API FFT / spectral energy heuristic | Instant, zero-network cough detection (event count, burst duration, wet/dry proxy) aligned with edge-AI design. |
| **RDT Strip Vision** | HTML5 Canvas ROI line-intensity analyzer (inspired by `rdt-scan`) | Zero-training offline detection for Control (`C`) and Test (`T`) bands, with blur/lighting warnings and annotated crop preview. |
| **Triage Engine** | Pure TypeScript deterministic decision tree (`src/core/triageTree.ts`) | 100% auditable, zero hallucinations, TDD unit-tested. Outputs `RED`, `YELLOW`, or `GREEN` plus matched clinical rules. |
| **SMS Codec** | Pure TypeScript GSM-7 encoder/decoder (`src/core/smsCodec.ts`) | Packs referral slips into `<= 160` characters with CRC-8 checksum and readable hospital decoder. |
| **Mandatory Gemini Backend** | Node.js/Express API proxy (`/api/gemini/*`) + **`@google/genai`** | Protects `GEMINI_API_KEY` server-side. Powers all 4 live Gemini touchpoints with structured JSON output + live status badge (`Gemini Connected`). |
| **Tests** | Vitest + Playwright (via `gstack` `/qa`) | Unit tests for triage tree, SMS codec, and RDT detector; live API smoke test for `/api/health/gemini`; browser QA before demo. |

### 3.2 High-Level Flow

1. **Offline Village Capture (No Internet Needed):**
   - Whisper Tiny transcribes nurse voice note -> offline regex parser extracts initial symptoms.
   - Web Audio API logs cough indicator.
   - Canvas RDT analyzer checks blur/light -> detects `C`/`T` lines -> saves cropped annotated image.
   - Deterministic iCCM/IMCI tree assigns `RED` / `YELLOW` / `GREEN` -> generates Referral Slip + `<= 160`-char SMS packet in IndexedDB `sms_outbox`.
2. **Online Sync & Live Gemini Enrichment:**
   - Signal returns -> outbox bursts SMS packets to `/api/sms/burst`.
   - Frontend automatically calls `/api/gemini/enrich-referral` (expands SMS + cleans Whisper transcript) and `/api/gemini/verify-rdt` (multimodal second opinion on RDT image).
3. **Hospital Doctor Copilot (Live Gemini Core):**
   - Doctor records or loads full doctor-patient conversation -> calls `/api/gemini/consult`.
   - Gemini returns: **diarized conversation**, **SOAP note**, **possible differential considerations**, **draft prescription & description suggestions** (with missing-safety flags + approval checkboxes), and **plain-language patient summary**.

## 4. Core Module Specifications

### 4.1 Deterministic Triage Decision Tree (`src/core/triageTree.ts`)

Inspired by WHO iCCM / IMCI danger-sign hierarchies. **Primary triage color is always deterministic** (zero LLM hallucination risk in the field); Gemini enriches, verifies, and documents rather than overriding urgent danger signs.

| Priority Tier | Trigger Rules (Any Match Escalates) | Recommended Action |
| :--- | :--- | :--- |
| **RED — Urgent Referral** | Unconscious / convulsions / unable to drink; severe chest indrawing or fast breathing; SpO2 < 90% (if entered); Malaria RDT `POSITIVE` **plus** fever >= 39.5°C, age < 5 yrs with lethargy, or persistent vomiting; cough >= 14 days with weight loss / blood-tinged sputum (TB referral flag). | Immediate pre-referral care, urgent SMS burst queued, dispatch to referral hospital. |
| **YELLOW — Same-Day Clinic** | Malaria RDT `POSITIVE` without danger signs; fever >= 38.0°C lasting >= 3 days; persistent wet cough / wheeze; moderate dehydration signs; RDT `INVALID` (repeat test needed). | Refer for clinician exam within 24 hours; flag repeat RDT if `INVALID`. |
| **GREEN — Home Care** | Malaria RDT `NEGATIVE`, temp < 38.0°C, no danger signs, mild cough < 7 days. | Supportive home care, hydration, return immediately if danger signs appear. |

### 4.2 Compressed SMS Burst Codec (`src/core/smsCodec.ts`)

Strictly **<= 160 GSM-7 characters** per referral slip:
```text
VT1|ID:8F2A|P:4F|T:39.2|C:W7|R:P|L:RED|DF:CHEST,FEV|CHK:A4
```

| Key | Meaning | Example Values |
| :--- | :--- | :--- |
| `VT1` | Protocol version | `VT1` |
| `ID` | Short case hash | `8F2A` |
| `P` | Patient age + sex | `4F`, `32M` |
| `T` | Temp (°C) | `39.2` or `NA` |
| `C` | Cough type + days | `D2` (dry 2d), `W7` (wet 7d), `N` (none) |
| `R` | Malaria RDT | `P` (pos), `N` (neg), `I` (invalid), `U` (untested) |
| `L` | Triage color | `RED`, `YEL`, `GRN` |
| `DF` | Danger flag codes | `CHEST`, `CONV`, `DRINK`, `VOM`, `TB`, `FEV` |
| `CHK` | CRC-8 hex checksum | `A4` |

### 4.3 RDT Test-Strip Vision Pipeline (`src/core/rdtVision.ts`)

1. **Quality Gate:** Check mean luminance + Laplacian blur variance.
2. **Window Alignment:** Horizontal cassette overlay box during camera capture.
3. **Band Extraction:** Red-channel chroma difference to highlight pink/red colloidal gold lines.
4. **Profile Peaks:** `C` absent -> `INVALID`; `C + T` -> `POSITIVE`; `C only` -> `NEGATIVE`.
5. **Visual Proof + Gemini Cross-Check:** Return annotated strip crop locally; when online, forward the crop to `/api/gemini/verify-rdt` for a **Gemini multimodal second-opinion badge** (`Gemini Vision: Agrees — Positive` or `Gemini Vision: Faint Test Line — Recheck`).

### 4.4 Mandatory Gemini API Proxy (`server/routes/gemini.ts`)

Use the **official unified `@google/genai` SDK** (`https://github.com/googleapis/js-genai`). Never expose `GEMINI_API_KEY` in client code, and never use the deprecated `@google/generative-ai` package.

**Environment Variables (`.env.example`):**
```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
PORT=8787
```

**Required Endpoints:**

| Method & Path | Purpose | Status Behavior |
| :--- | :--- | :--- |
| `GET /api/health/gemini` | Lightweight startup & UI badge ping verifying `GEMINI_API_KEY` is configured and reachable. | Top bar displays green `Gemini API Live` pill (or red warning if key missing). |
| `POST /api/gemini/consult` | **Core Hospital Copilot.** Input: raw full doctor-patient transcript + optional CHW referral slip. Output (strict JSON): diarized conversation, SOAP note, possible differentials, draft prescription & description suggestions (with rationale + missing safety checks), plain-language patient summary. | Required live Gemini call; if offline, saves encounter to IndexedDB and shows `Pending Gemini Sync`. |
| `POST /api/gemini/enrich-referral` | Expands compressed SMS burst + raw Whisper Tiny voice note into structured JSON symptoms + physician handoff brief. | Runs automatically when SMS outbox bursts online. |
| `POST /api/gemini/verify-rdt` | Sends RDT strip image (`inlineData` base64) + local Canvas result to Gemini Vision for multimodal second-opinion verification. | Displays `Gemini Vision Verification` card right beside the local crop. |
| `POST /api/sms/burst` | Receives compressed SMS packets, verifies CRC-8 checksum, decodes referral, and posts to the SMS Receiving Hub. | Drains IndexedDB `sms_outbox` when signal returns. |

**Minimal Reference Snippet (`server/routes/gemini.ts`):**
```ts
import { GoogleGenAI, Type } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

export async function generateConsultationDoc(transcript: string, referralContext?: string) {
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Analyze this hospital doctor-patient consultation${referralContext ? ` (linked CHW referral: ${referralContext})` : ''}:\n\n${transcript}`,
          },
        ],
      },
    ],
    config: {
      systemInstruction:
        'You are a clinical documentation and decision-support copilot. Never issue a final autonomous diagnosis or final prescription. Label all diagnostic ideas as Possible Considerations and all medication ideas as Draft Suggestions requiring licensed clinician review and allergy/weight/pregnancy verification. Return strict JSON.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          diarizedConversation: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                speaker: { type: Type.STRING },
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
                urgency: { type: Type.STRING },
              },
            },
          },
          suggestedPrescriptions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                medicationOrAction: { type: Type.STRING },
                descriptionSuggestion: { type: Type.STRING },
                rationale: { type: Type.STRING },
                missingChecks: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
            },
          },
          patientSummary: { type: Type.STRING },
        },
        required: ['diarizedConversation', 'soapNote', 'suggestedPrescriptions', 'patientSummary'],
      },
    },
  });

  return JSON.parse(response.text || '{}');
}
```

## 5. Data Models (`src/core/types.ts`)

```ts
export type TriageLevel = 'RED' | 'YELLOW' | 'GREEN';
export type RdtOutcome = 'POSITIVE' | 'NEGATIVE' | 'INVALID' | 'UNTESTED';

export interface SymptomSnapshot {
  patientLabel: string;
  ageYears?: number;
  sex?: 'M' | 'F' | 'U';
  temperatureC?: number;
  coughType?: 'NONE' | 'DRY' | 'WET';
  coughDays?: number;
  dangerSigns: string[];
  rawVoiceNote: string;
  source: 'WHISPER_TINY' | 'MANUAL';
}

export interface RdtResult {
  outcome: RdtOutcome;
  controlPeakScore: number;
  testPeakScore: number;
  confidence: number;
  qualityOk: boolean;
  qualityWarnings: string[];
  annotatedCropDataUrl?: string;
  geminiVerification?: {
    agreement: 'AGREE' | 'UNCERTAIN' | 'DISAGREE';
    observedBands: string;
    note: string;
  };
}

export interface SmsPacket {
  id: string;
  caseId: string;
  payload: string;      // <= 160 chars GSM-7
  charCount: number;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  createdAt: string;
  sentAt?: string;
}

export interface HospitalConsultation {
  id: string;
  linkedCaseId?: string;
  rawTranscript: string;
  diarizedConversation?: Array<{ speaker: string; text: string }>;
  soapNote?: {
    subjective: string;
    objective: string;
    assessment: string;
    plan: string;
  };
  possibleDifferentials?: Array<{ condition: string; rationale: string; urgency: string }>;
  suggestedPrescriptions?: Array<{
    medicationOrAction: string;
    descriptionSuggestion: string;
    rationale: string;
    missingChecks: string[];
    clinicianApproved: boolean;
  }>;
  patientSummary?: string;
  geminiModelUsed?: string;
  disclaimer: string;
}
```

## 6. UI / UX Layout & Visual Design

Design for **harsh sunlight, low battery, stressed health workers, and crystal-clear hackathon demos**.

- **Surfaces:** Crisp daylight-readable `#F8FAFC` with optional OLED dark mode (`#0B1220`).
- **Primary Brand Accent:** Deep Teal `#0F766E`.
- **Triage Traffic Lights (Always paired with icon + bold text):**
  - `RED`: `#DC2626` / tint `#FEE2E2` — **URGENT REFERRAL**
  - `YELLOW`: `#D97706` / tint `#FEF3C7` — **CLINIC REVIEW**
  - `GREEN`: `#16A34A` / tint `#DCFCE7` — **HOME CARE**
- **Persistent Top Status Bar:** Mode switcher (`Village CHW` | `Hospital Doctor` | `SMS Receiving Hub`), **Offline / Online** demo toggle, **Gemini API Status Pill** (`Gemini Live` / `Queued Offline`), and **Outbox Queue Badge**.
- **Village CHW View:** Single-column mobile/tablet flow: Voice Note + Cough -> RDT Scanner (with local + Gemini Vision badges) -> Editable Symptom Chips -> Huge Color-Coded Triage Result + Referral Slip + GSM-7 Char Counter (`62/160`) + **Queue / Burst Now**.
- **Hospital Doctor Copilot View:** 2-column desktop split: Left = Live Encounter Recorder & Full Conversation Document; Right = **Gemini Output Tabs** (`SOAP Note` | `Possible Differentials` | `Prescription & Description Suggestions` with **Approve / Edit / Dismiss** | `Patient Summary`). Persistent clinician safety banner at top.
- **SMS Receiving Hub:** Live incoming decoded packets (`RED` pinned top), **Gemini-Expanded Referral Brief**, and one-click **Open in Hospital Copilot**.

## 7. Repository Directory Structure

```text
villagetriage-audio/
├── CLAUDE.md                        # Paste Section 8 below here
├── GLOSSARY.md                      # Domain terms (RDT, iCCM, IMCI, SOAP, GSM-7)
├── docs/
│   ├── DESIGN.md                    # This document
│   ├── adr/                         # Architecture Decision Records
│   └── agents/                      # Config written by /setup-matt-pocock-skills
├── server/
│   ├── index.ts                     # Lightweight Express API proxy (protects GEMINI_API_KEY)
│   └── routes/
│       ├── gemini.ts                # @google/genai endpoints (/consult, /enrich-referral, /verify-rdt)
│       └── sms.ts                   # Simulated SMS burst receiver + CRC-8 decoder
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── core/
│   │   ├── types.ts
│   │   ├── triageTree.ts            # Deterministic iCCM/IMCI rules + Vitest tests
│   │   ├── triageTree.test.ts
│   │   ├── symptomParser.ts         # Offline regex/keyword extraction
│   │   ├── smsCodec.ts              # GSM-7 compressor/decompressor + CRC-8
│   │   ├── smsCodec.test.ts
│   │   ├── rdtVision.ts             # Canvas quality check + C/T line detector
│   │   └── db.ts                    # IndexedDB (Dexie) offline persistence & sync queue
│   ├── workers/
│   │   └── whisperWorker.ts         # Transformers.js Whisper Tiny Web Worker
│   ├── components/
│   │   ├── StatusBar.tsx            # Offline toggle + Gemini Live pill + outbox badge
│   │   ├── ChwTriageView.tsx
│   │   ├── RdtScanner.tsx
│   │   ├── ReferralSlipCard.tsx
│   │   ├── HospitalCopilotView.tsx
│   │   └── SmsHubView.tsx
│   └── data/
│       └── demoCases.ts
├── public/
│   └── manifest.webmanifest
├── .env.example
├── package.json
└── vite.config.ts
```

## 8. Ready-to-Use `CLAUDE.md` (Drop into Repo Root)

```markdown
# CLAUDE.md — VillageTriage Audio

## Project Mission
Build **VillageTriage Audio**: an offline-first Community Health Worker (CHW) triage companion (Whisper Tiny STT + cough check + RDT vision + deterministic triage tree + <=160-char SMS burst) **tightly integrated with the live Gemini API (`@google/genai`)** for Hospital Doctor Copilot (full conversation documentation, SOAP notes, possible differentials, draft prescription & description suggestions), Whisper transcript cleanup, multimodal RDT second-opinion checks, and compressed SMS referral expansion.

## Mandatory Engineering Workflow & Reference Repos
Follow the discipline from:
- `garrytan/gstack`: plan before coding, run review & browser QA before shipping.
- `backnotprop/pstack`: small ordered commits, high signal code, ruthless simplicity, parallel subagents where safe.
- `mattpocock/skills`: keep `GLOSSARY.md` and `docs/adr/` updated, work via tracer-bullet tickets, TDD on core logic.
- `karpathy/llm.c`: minimal dependencies, clean readable single-purpose files, edge/CPU efficiency first.
- `storytold/craft-anything`: Study -> Build -> Check -> Ready verification loop on every UI/flow change.

## Hard Architectural Rules
1. **Gemini API is mandatory**: Wire live `@google/genai` calls in `server/routes/gemini.ts` for `/consult`, `/enrich-referral`, and `/verify-rdt`, plus `GET /api/health/gemini`. Never replace live Gemini calls with hardcoded fake responses as the default path.
2. **Use the current Gemini SDK**: Always use `@google/genai` (`new GoogleGenAI({})`), never the deprecated `@google/generative-ai`.
3. **Protect `GEMINI_API_KEY`**: Never import `@google/genai` or read `GEMINI_API_KEY` in client browser code.
4. **Deterministic field triage**: Primary RED/YELLOW/GREEN assignment lives in `src/core/triageTree.ts` with Vitest tests. Never ask Gemini to override urgent danger signs.
5. **Offline core never breaks**: Voice capture, RDT reading, triage, referral slip, and SMS queueing MUST succeed with zero internet access (`IndexedDB` via Dexie) and automatically trigger Gemini enrichment when connectivity returns.
6. **Clinician-in-the-loop safety**: All Gemini hospital outputs must be labeled as draft suggestions requiring licensed clinician verification, flagging missing allergies, pediatric weight, and pregnancy checks.
7. **SMS budget**: Every encoded SMS packet in `src/core/smsCodec.ts` must be valid GSM-7 and `<= 160` characters with a verifiable CRC-8 checksum.

## Commands
- `npm run dev` — Start Vite frontend + Express Gemini API proxy
- `npm run test` — Run Vitest unit tests (`triageTree`, `smsCodec`, `symptomParser`, `rdtVision`)
- `npm run build` — Production PWA build & typecheck (`tsc --noEmit && vite build`)
```

## 9. Tonight's Setup Checklist (Sunday, Dec 20, 2026)

1. **Create GitHub repo** (`villagetriage-audio`) with MIT license + `.gitignore` (Node + `.env`).
2. **Drop in** `docs/DESIGN.md` (this file) and `CLAUDE.md` (Section 8).
3. **Verify toolchain**: Node.js `>= 20` (v22 recommended for `@google/genai` v3+), Git, Bun (for `gstack`), Claude Code.
4. **Get & verify your `GEMINI_API_KEY`** from Google AI Studio and place it in `.env` (gitignored!). Run a 1-second test request tonight so you know quota & model name work cleanly.
5. **Install workflow skills**:
   - `gstack`: `git clone --single-branch --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack && cd ~/.claude/skills/gstack && ./setup`
   - `pstack`: `npx skills add backnotprop/pstack`
   - `mattpocock/skills`: `claude plugin install mattpocock-skills@claude-plugins-official` (run `/setup-matt-pocock-skills` inside repo)
6. **Stage demo props**: 2–3 clear malaria RDT photos (positive, negative, invalid) + 1 short backup nurse voice note + 1 doctor-patient dialogue script.

## 10. Tomorrow's Hackathon Execution Plan (Monday, Dec 21, 2026)

| Time Block | Focus | Agent Workflow Step | Done Criteria |
| :--- | :--- | :--- | :--- |
| **0:00 – 0:45** | Repo init, scaffold PWA + Express proxy, verify `GEMINI_API_KEY` | `pstack` `/poteto-mode` + `mattpocock` `to-tickets` | `GET /api/health/gemini` returns `{ ok: true, model }` live. |
| **0:45 – 2:00** | Core offline logic: `triageTree.ts`, `smsCodec.ts`, `symptomParser.ts`, `db.ts` | TDD via `mattpocock` `implement` | All Vitest unit tests green; SMS strictly `<= 160` chars. |
| **2:00 – 3:30** | CHW Offline UI: Whisper Tiny worker + RDT Vision Canvas + Referral Slip | Parallel build (`ChwTriageView`, `RdtScanner`, `ReferralSlipCard`) | Complete triage works with network turned OFF. |
| **3:30 – 5:00** | **Live Gemini Integration**: `/consult`, `/enrich-referral`, `/verify-rdt` + Hospital Copilot UI | `@google/genai` structured JSON output | Live SOAP + full conversation + draft prescriptions + RDT second opinion render cleanly. |
| **5:00 – 6:00** | SMS Receiving Hub + Offline -> Signal Return Gemini burst flow | Connect `SmsHubView` -> `HospitalCopilotView` | Clicking **Burst Now** decodes SMS + auto-triggers Gemini handoff brief. |
| **6:00 – 7:00** | Polish, PWA install check, QA & regression pass | `gstack` `/review` + `/qa` + `craft-anything` check | Zero console errors, crisp `Gemini Live` status pill, responsive UI. |
| **7:00 – 7:30** | Rehearse 3-minute pitch twice + push clean GitHub repo | `gstack` `/ship` | Repo pushed with README, screenshots, and `.env.example` (no leaked key!). |
