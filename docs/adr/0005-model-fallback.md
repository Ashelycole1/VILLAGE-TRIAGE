# ADR 0005 — Model id from env, with an automatic fallback chain

**Status:** accepted

**Context.** Gemini model ids get retired. A demo that dies on a 404 is unrecoverable on stage.

**Decision.** The server tries `GEMINI_MODEL`, then `gemini-flash-latest`, then `gemini-2.5-flash`. It moves to the next id only on not-found or unsupported errors. Auth and quota errors surface immediately. The model that answered is remembered and shown in the UI.

**Consequences.** Swapping models is a one-line `.env` change, and a retired default never breaks the demo.
