# VillageTriage: 3-minute pitch and demo script

## Before you go on stage (10 minutes before)

1. `npm run dev:phone` on the laptop. Open `https://<laptop-ip>:5173/#/chw` on the phone (accept the certificate warning once). Open `https://localhost:5173/#/hub` and `#/doctor` on the laptop.
2. Check the top-bar pill says **Gemini Live**.
3. Run the whole demo once. Every Gemini answer is cached on the server, so the same steps on stage come back instantly and use no quota.
4. On the hub, press **Load sample day** so the dashboard shows 14 referrals from five villages.
5. Turn the phone volume up (read-aloud, cough sounds, the hub beep).

## Script

**0:00 Problem (20 s).** A child with malaria and pneumonia can die within a day. The health worker who sees her first has a basic phone, no internet, and a long walk to the clinic. The doctor at the hospital knows nothing about her until she arrives. Check the WHO's latest figures before quoting numbers.

**0:20 Village, offline (60 s).** Turn on airplane mode.
- *Patient:* press **Demo nurse note**. Speech becomes text on the phone, with no internet.
- *Cough:* press **Demo wet cough**. The phone hears 3 coughs and calls them wet.
- *Malaria test:* press **positive**. The phone finds the C and T lines.
- *Result:* **URGENT REFERRAL**. Press the speaker button: the phone reads the instructions aloud for families who can't read.
- **Save**. The referral is a 70-character SMS, waiting for signal.

**1:20 Signal returns (30 s).** Turn airplane mode off. The SMS goes out, the hub beeps, and the RED case jumps to the top. Gemini checks the test photo and writes the doctor's handoff.

**1:50 Doctor (40 s).** Press **Start consultation**, then **Demo consultation**, then **Write my notes with Gemini**. Show:
- the full conversation, with Doctor and Caregiver labelled
- the SOAP note
- draft prescriptions with weight-based dosing and missing checks; press **Approve** on one
- the patient summary in Luganda

Point out that the note can't be signed until every draft has been reviewed.

**2:30 District (20 s).** On the hub, press **Analyse referrals**. Gemini flags an ALERT: a malaria cluster in Bwera, three invalid tests in Nyahuka (a test-kit or training problem), and two presumptive TB cases.

**2:50 Close (10 s).** "WHO rules decide urgency, so AI never lowers it. Gemini does the paperwork, the second opinion and the language. It works on a cheap phone, on 2G, and without internet."

## Questions judges will ask

- **What if Gemini is wrong?** The colour comes from tested, fixed WHO iCCM/IMCI rules that Gemini cannot change. Gemini output is labelled draft, and prescriptions need approval line by line.
- **Privacy?** Speech recognition, cough analysis and test reading happen on the phone. The SMS carries no name, only a 4-character case code. The Gemini key stays on the server.
- **Why SMS?** In many rural areas, 2G voice and SMS reach places mobile data doesn't. One 160-character message gets through.
- **Accuracy?** The triage rules have 49 unit tests. The RDT reader follows RDTScan's published method, which reported 96–97% accuracy against expert readers in Kenya and Australia. Gemini gives a second opinion on every photo.
- **What's next?** MedGemma on the phone for richer offline reasoning, a real SMS gateway (Africa's Talking) on `/api/sms/inbound`, sync with DHIS2, and a field pilot with a CHW programme.
