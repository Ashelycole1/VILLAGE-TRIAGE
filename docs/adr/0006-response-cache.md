# ADR 0006 — Cache Gemini answers by request hash

**Status:** accepted

**Context.** Free-tier keys get about 20 requests per day per model, and replies can take 25–60 s on a congested network. Rehearsals were using up the quota before the real demo.

**Decision.** `generateJson` hashes the full request (parts, system prompt, schema, temperature) and stores the parsed answer in `server/data/gemini-cache.json`, which keeps the last 300 answers. A hit returns at once and is labelled `cached` in the UI. Models that return 429 are skipped for an hour. The health check uses `models.get`, which costs no quota.

**Consequences.** Identical inputs (the same audio, photo or packet) always get the same answer instantly. Any new input still goes to Gemini live. `GEMINI_CACHE=0` turns caching off.
