# Glossary

**CHW** — Community Health Worker. A trained lay health worker serving a village, often the first and only contact with the health system.

**iCCM** — integrated Community Case Management (WHO/UNICEF). Protocol letting CHWs assess and treat malaria, pneumonia and diarrhoea in children under 5, and refer danger signs.

**IMCI** — Integrated Management of Childhood Illness (WHO). The clinic-level protocol whose *general danger signs* (unable to drink/breastfeed, vomits everything, convulsions, lethargic/unconscious) mean urgent referral.

**Danger sign** — A finding that, on its own, makes the case RED. In code: `DangerSign` in `src/core/types.ts`.

**Triage level** — RED (urgent referral), YELLOW (clinic review within 24 h), GREEN (home care). Computed only by `triageTree.ts`.

**Fast breathing** — IMCI age-banded respiratory rate threshold: ≥60 under 2 months, ≥50 at 2–12 months, ≥40 at 1–5 years.

**RDT** — Rapid Diagnostic Test. Lateral-flow cassette; malaria RDTs detect P. falciparum HRP2 and/or pan-LDH antigen.

**C line / T line** — Control and Test bands in the RDT result window. C absent → INVALID. C+T (any intensity) → POSITIVE. C only → NEGATIVE.

**Faint line** — A T band that is visible but weak; still POSITIVE, flagged for a re-read.

**Chroma profile** — Per-column average of `(R−G) + ½(B−G)` across the result window; colloidal-gold lines show up as peaks.

**Laplacian variance** — Sharpness metric; a low value means the photo is blurry.

**GSM-7** — The 7-bit SMS alphabet. One segment holds 160 septets. Extension-table characters (like `|`) cost two septets.

**CRC-8** — 8-bit checksum (poly 0x07) appended as `CHK:XX`, so the hub can detect a corrupted or hand-edited packet.

**SMS burst** — Draining the queued outbox to the hub the moment connectivity returns.

**SBAR** — Situation, Background, Assessment, Recommendation: the structure of the Gemini handoff brief.

**SOAP note** — Subjective, Objective, Assessment, Plan: the clinical note format the copilot drafts.

**Diarization** — Labelling who spoke each turn (Doctor / Patient / Caregiver / Nurse).

**Draft suggestion** — A Gemini medication or action idea that a clinician must Approve, Edit or Dismiss before sign-off.

**Missing checks** — Safety information not documented in the encounter (allergies, weight, pregnancy, renal function…) that a draft depends on.
