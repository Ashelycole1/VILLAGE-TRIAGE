# CLAUDE.md — VillageTriage Audio

## Project Mission
Build **VillageTriage Audio**: an offline-first Community Health Worker (CHW) triage companion (Whisper Tiny STT + cough check + RDT vision + deterministic triage tree + <=160-char SMS burst) **tightly integrated with the live Gemini API (`@google/genai`)** for Hospital Doctor Copilot (full conversation documentation, SOAP notes, possible differentials, draft prescription & description suggestions), Whisper transcript cleanup, multimodal RDT second-opinion checks, and compressed SMS referral expansion.

Full spec: `docs/DESIGN.md`. Terms: `GLOSSARY.md`. Decisions: `docs/adr/`.

## Mandatory Engineering Workflow & Reference Repos
- `garrytan/gstack`: plan before coding, run review & browser QA before shipping.
- `backnotprop/pstack`: small ordered commits, high signal code, ruthless simplicity.
- `mattpocock/skills`: keep `GLOSSARY.md` and `docs/adr/` updated, TDD on core logic.
- `karpathy/llm.c`: minimal dependencies, clean single-purpose files, edge/CPU efficiency first.
- `storytold/craft-anything`: Study -> Build -> Check -> Ready on every UI/flow change (`npm run qa:smoke`).

## Hard Architectural Rules
1. **Gemini API is mandatory**: live `@google/genai` calls for `/api/gemini/consult`, `/enrich-referral`, `/verify-rdt`, plus `GET /api/health/gemini`. Never replace them with hardcoded fake responses.
2. **Current SDK only**: `@google/genai`, never `@google/generative-ai`.
3. **Protect `GEMINI_API_KEY`**: only `server/gemini.ts` imports the SDK or reads the key.
4. **Deterministic field triage**: RED/YELLOW/GREEN comes only from `src/core/triageTree.ts` (tested). Gemini never overrides danger signs.
5. **Offline core never breaks**: voice, RDT, triage, slip and SMS queueing work with zero network; Gemini enrichment runs automatically when connectivity returns (`src/lib/sync.ts`).
6. **Clinician-in-the-loop**: hospital outputs are drafts with `missingChecks`; sign-off requires every draft reviewed.
7. **SMS budget**: every packet is GSM-7 and <= 160 septets (`|` costs 2) with a valid CRC-8.
8. **All network calls go through `api()` in `src/lib/net.ts`** so the demo airplane-mode switch is honoured.

## Commands
- `npm run dev` — Vite (5173) + Express API proxy (8787)
- `npm test` — Vitest unit tests
- `npm run build` — `tsc --noEmit && vite build`
- `npm run qa:smoke | qa:whisper | qa:rdt` — headless Chrome checks (dev server must be running)
