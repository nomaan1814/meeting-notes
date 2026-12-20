# Backend

NestJS server that turns the desktop app's audio into text. Rules: [AGENTS.md](AGENTS.md). Decisions: [decision.md](decision.md). Docs: [docs/](docs/README.md).

## Run it

1. Get a free key at https://console.groq.com/keys
2. `cp .env.example .env` and put the key in `.env` (never commit it)
3. Start it:

| Command | What it does |
|---|---|
| `npm run start:dev` | Run with reload as you edit |
| `npm run build` then `npm start` | Run the built version |
| `npm run check` | Type check, lint and all tests |
| `npm test` | Unit tests |
| `npm run test:e2e` | End-to-end tests over a real WebSocket |

It listens on `ws://127.0.0.1:3000/transcription`. Without `GROQ_API_KEY` it refuses to start.

## Talking to it

Open a WebSocket and send binary messages. Each one is one chunk of one track:

| Bytes | Meaning |
|---|---|
| 1 | Track: `0` = microphone, `1` = meeting audio |
| 4 | Sequence number (big-endian), chosen by the app |
| rest | Raw audio: 16 kHz, mono, 16-bit little-endian, no header |

It answers with JSON text messages:

```json
{ "type": "transcript", "sequence": 7, "track": "mic", "text": "..." }
{ "type": "error", "sequence": 7, "track": "system", "code": "rate_limited", "message": "..." }
```

Error codes: `invalid_chunk`, `too_large`, `invalid_message`, `too_busy`, `rate_limited`, `provider_failed`, `timeout`. Full details: [docs/specs/transcription.md](docs/specs/transcription.md).

## Layout

```
src/
  main.ts  app.module.ts
  config/                    Environment variables and their checks
  features/transcription/    The transcription feature (gateway, service, Groq client)
test/                        End-to-end tests
scripts/check-model.mjs      Tries Groq with a real WAV file
```
