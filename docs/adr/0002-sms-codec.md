# ADR 0002 — Pipe-delimited GSM-7 packet, counted in septets, with CRC-8

**Status:** accepted

**Context.** The design format uses `|` separators. `|` is in the GSM-7 *extension* table, so each one costs 2 septets. Counting JavaScript characters would under-count the real SMS length.

**Decision.** Keep the readable design format, but budget it in septets (`gsm7Length`). If a packet would go over 160, trailing flags are dropped, least urgent first (`FLAG_PRIORITY`). CRC-8 (poly 0x07) covers everything before `|CHK:`. Optional `O:` carries SpO2. Infants are written `6mF`.

**Consequences.** A typical packet is about 70 septets, well under budget. The hub can detect a corrupted or hand-edited packet and ask for a resend.
