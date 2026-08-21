# SIDIKBank v9.2.38 — BI-FAST Only Google Sheet Control

- SERVICE STATUS Google Sheet controls only BI_FAST transaction availability.
- Other transfer types are not disabled by SERVICE STATUS.
- RTOL is not tied to RTGS.
- BI-FAST status/message are read from Google Sheet through Netlify.
- BI-FAST NORMAL+TRUE is allowed; MAINTENANCE/GANGGUAN/FALSE is blocked.
- SIDIKBank login maintenance remains separately controlled by SIDIKBANK_MAINTENANCE / SIDIKBANK STATUS.
- Login maintenance message is shown as a marquee from the Google Sheet message.
