# ADR 0003 — The hub enriches each packet once; devices pull the result

**Status:** accepted

**Context.** Both the CHW device and the hospital hub want the Gemini referral brief. Calling Gemini from each would double cost and quota.

**Decision.** `POST /api/sms/burst` decodes and stores the packet, then calls Gemini server-side (with the voice note and the rules that fired). Hub screens get the result over SSE, and the CHW device polls `/api/sms/inbox/case/:code`. RDT verification runs from the device, because only the device holds the strip photo.

**Consequences.** One Gemini call per referral. A real SMS gateway can post to `/api/sms/inbound` and gets the same enrichment, though without a voice note.
