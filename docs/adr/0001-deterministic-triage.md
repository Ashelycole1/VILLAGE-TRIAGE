# ADR 0001 — Triage colour is deterministic; Gemini only enriches

**Status:** accepted

**Context.** Field triage has to work with no network and give the same answer every time. A model that hallucinates a downgrade from RED could kill a child.

**Decision.** `src/core/triageTree.ts` is the only thing that assigns RED/YELLOW/GREEN. It implements the design-doc rules plus two IMCI additions: lethargy in an under-5 is RED, and respiratory rate is checked against the age-banded fast-breathing thresholds. Gemini receives the rules that fired and may report a disagreement (`consistencyWithTriage`, `safetyFlags`). It can never change the colour.

**Consequences.** Rules are auditable and unit-tested. Clinical edge cases are added as new rules with tests, never as prompt tweaks.
