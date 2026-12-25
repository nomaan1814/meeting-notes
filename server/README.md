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

It listens on `ws://127.0.0.1:5000/transcription`. Without `GROQ_API_KEY` it refuses to start.

## Try it by hand

With the backend running, send it a WAV file (16 kHz, mono, 16-bit, like the desktop app's recordings):

```
node scripts/send-wav.mjs "<file.wav>" [--seconds 30] [--track mic|system]
```

It cuts the file into chunks, sends them the way the app will, and prints each reply and the joined transcript. Every 30 seconds of audio is one Groq request, so use a short file.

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
scripts/send-wav.mjs         Sends a WAV file to the running backend
```


## Database and login

The backend needs Postgres. Create a database called `meeting_notes`, then put these in `.env` (see `.env.example`):

```
DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/meeting_notes
JWT_SECRET=<at least 32 random characters: openssl rand -hex 32>
```

The tables are created automatically when the backend starts (migrations in `src/database/migrations`).

Tests that need Postgres run when `TEST_DATABASE_URL` points to an empty test database (for example `meeting_notes_test`); they are skipped without it:

```
TEST_DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/meeting_notes_test npm run check
```


## AI notes, Ask, and transcribing again

After a meeting is saved, the backend writes notes from its transcript (one request at a time, in English). `POST /meetings/:id/notes` writes them again, `POST /meetings/:id/transcribe` transcribes the saved audio again, and `POST /meetings/:id/ask` answers a question about the meeting. See `docs/specs/meeting-notes-and-ask.md`.

To compare chat models yourself (it uses an invented transcript, and your key is read from `.env` by Node, never printed):

```
npm run build
node --env-file=.env scripts/check-chat.mjs [model ...]
```
