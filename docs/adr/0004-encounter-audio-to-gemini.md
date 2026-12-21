# ADR 0004 — Send encounter audio to Gemini, not just a transcript

**Status:** accepted

**Context.** Whisper Tiny produces a single stream of text with no speakers. Diarizing that text after the fact is guesswork.

**Decision.** The hospital recorder keeps a 16 kHz mono WAV, which is about 32 KB/s, so a 5-minute visit is about 10 MB. That WAV goes to Gemini as `inlineData` together with the rough on-device transcript as a hint. Gemini diarizes from the voices themselves. Encounters recorded offline keep their audio in IndexedDB until sync.

**Consequences.** Better speaker labels and fewer transcription errors in medical terms. Uploads are larger, so the server JSON limit is set to 25 MB.
