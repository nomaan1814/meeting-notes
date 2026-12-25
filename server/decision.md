# Decisions

A log of the choices that shape this backend. Newest at the bottom.

**How to use it**

- Add an entry when a choice is hard to undo or someone might ask "why did we do it this way?"
- Don't edit an accepted entry. To change your mind, add a new entry and mark the old one `Superseded by D-00X`.
- Statuses: `Proposed`, `Accepted`, `Superseded`.

**Entry format**

```
## D-000: Short title
Date: YYYY-MM-DD · Status: Accepted
Context: What problem forced a choice?
Decision: What we chose.
Why: The reasons, and what we gave up.
```

---

## D-001: Backend framework is NestJS
Date: 2026-12-20 · Status: Accepted
Context: We need a Node.js backend that will grow from transcription into notes and questions.
Decision: Use NestJS with TypeScript.
Why: It has a clear module structure that suits feature-based code, built-in dependency injection (easy to replace OpenRouter with a fake in tests), validation and WebSocket support. The cost is more setup and concepts than a plain Express server.

## D-002: Code is organised by feature
Date: 2026-12-20 · Status: Accepted
Context: Folders grouped by type (`controllers/`, `services/`) spread one feature across many places.
Decision: Group code by feature under `src/features/<feature>/`. Only `common/` is shared.
Why: A feature can be understood, changed or removed in one folder. The cost is some discipline about what may be imported across features (see `AGENTS.md`).

## D-003: Spec-driven development
Date: 2026-12-20 · Status: Accepted
Context: AI-assisted coding is fast but drifts from what we intended.
Decision: Every feature starts as an approved spec in `docs/specs/`. Tests come from its acceptance criteria, then code.
Why: The spec is the source of truth and the review point. It costs time up front and keeps scope from growing unnoticed.

## D-004: TypeScript in strict mode everywhere
Date: 2026-12-20 · Status: Accepted
Context: The desktop app was converted to TypeScript. The backend will share message shapes with it.
Decision: Strict TypeScript in both projects. No `any`.
Why: Mistakes show up while typing instead of at run time.

## D-005: The desktop app streams audio to the backend over WebSocket
Date: 2026-12-20 · Status: Accepted
Context: Transcription should feel live, so the app sends audio every 30 seconds while recording.
Decision: Electron sends raw PCM (16 kHz, mono, 16-bit) as binary WebSocket messages. The backend replies on the same socket with the text for each chunk.
Why: No file uploads and no extra encoding. The cost is a socket to manage instead of simple requests.

## D-006: The backend sends audio to OpenRouter as multipart WAV
Date: 2026-12-20 · Status: Superseded by D-011 (the provider changed; the multipart WAV part still stands)
Context: OpenRouter's transcription endpoint accepts base64 JSON or multipart, and is not a streaming API.
Decision: Wrap each chunk in a WAV header and send it as multipart to `POST /api/v1/audio/transcriptions`.
Why: Multipart sends the raw bytes; base64 makes them about 33% bigger. The model `fish-audio/transcribe-2-pro:free` lists no streaming mode, so the delay is the chunk length plus processing time.
Open risk: Its page says it has no public standard endpoint. Test it with a short clip before building on it.

## D-007: Tests use Jest
Date: 2026-12-20 · Status: Accepted
Context: The desktop app uses Vitest, but NestJS's tooling is built around Jest.
Decision: Use Jest in the backend.
Why: It works with NestJS decorators without extra setup. Two test tools across the project is a small cost.

## D-008: Plain WebSocket (`ws`), not Socket.IO
Date: 2026-12-20 · Status: Accepted
Context: The app streams binary audio to the backend (D-005). NestJS supports both a plain WebSocket adapter and Socket.IO.
Decision: Use the plain `ws` adapter (`@nestjs/platform-ws`). The Electron window connects with the browser's built-in `WebSocket`.
Why: Nothing extra to install in the app, and binary messages work directly. We give up Socket.IO's automatic reconnection and rooms, which we don't need yet. Accepted when the transcription spec was approved.

## D-009: Two audio tracks, with a 5-byte header on every chunk
Date: 2026-12-20 · Status: Accepted
Context: We want transcripts labelled "You" and "Others". The app records the microphone and the meeting audio separately before mixing them.
Decision: The app sends the two tracks as separate chunks. Each binary message starts with 1 byte for the track and 4 bytes for a sequence number chosen by the app. The backend repeats both in its reply.
Why: Speaker labels come free from the track, with no speaker-recognition model. The sequence number lets the app match replies that arrive out of order and pair the two tracks for the same time window. The cost is twice the requests to OpenRouter and a slightly more complex message format. Replaces the single-track format in D-005.

## D-010: Retry a failed transcription once
Date: 2026-12-20 · Status: Accepted
Context: Brief network errors and 5xx answers from OpenRouter are common, and a lost chunk is a hole in the transcript.
Decision: On a network error or a 5xx answer, wait `RETRY_DELAY_MS` (1 second) and try once more. Never retry 429, other 4xx or a timeout.
Why: Retrying a 429 mostly repeats the rejection and makes it worse, and retrying a timeout would hold the chunk for nearly two minutes. The cost is a little extra code and, in the worst case, a second request per chunk.

## D-011: Transcription uses Groq (Whisper), not OpenRouter
Date: 2026-12-20 · Status: Accepted (the model was changed by D-013)
Context: The OpenRouter model needs at least $0.50 account balance for any audio request (HTTP 402), and OpenRouter lists no free transcription model.
Decision: Send audio to Groq's OpenAI-compatible endpoint `POST https://api.groq.com/openai/v1/audio/transcriptions` with the model `whisper-large-v3-turbo`. The request stays multipart WAV (file and model). OpenRouter is not used for transcription.
Why: Groq has a free tier and its docs list the model as production-ready. Its free limits are small (see the spec's limits section) and not clearly stated, so we must check them in the account. Open risk: if the free tier is too small, we skip silent chunks or move to a paid plan. Only the provider client inside the transcription feature changes if we switch again.

## D-012: The app skips silent tracks instead of sending them
Date: 2026-12-20 · Status: Accepted
Context: Groq's free plan allows 1,800 audio seconds an hour and 100 requests a day, and every request counts as at least 10 seconds. Sending both tracks every 30 seconds uses about 25 minutes of meeting a day.
Decision: The desktop app checks each 30-second chunk and does not send a track that has no speech on it. The backend does not detect silence and treats every chunk as real audio.
Why: Often only one person talks at a time, so a track is silent much of the time. Skipping those chunks saves requests without losing any words, and costs nothing. The cost is a small amount of audio analysis in the app, which needs its own spec. If limits still bite, the fallbacks are a paid Groq plan or one mixed track.

## D-013: Use whisper-large-v3, not the turbo model
Date: 2026-12-20 · Status: Accepted
Context: We compared Groq's two Whisper models on the same real meeting recordings (English with some Hindi).
Decision: Default model is `whisper-large-v3`. It stays configurable with `GROQ_TRANSCRIPTION_MODEL`.
Why: It gave proper punctuation and names, and readable text where the turbo model produced wrong-script text. It took about 1.3 to 1.8 seconds for 90 seconds of audio, so speed is not a problem. It costs more on a paid plan (Groq lists $0.111 against $0.04 per hour). Hindi is still imperfect, and a language option can be added later.

## D-014: Dependencies and toolchain
Date: 2026-12-20 · Status: Accepted
Context: Every dependency needs a reason (see AGENTS.md). We started on NestJS 12, whose packages are ES modules.
Decision:
- Runtime: `@nestjs/common`, `@nestjs/core` (framework); `@nestjs/platform-express` (the HTTP server Nest needs under the WebSocket); `@nestjs/websockets`, `@nestjs/platform-ws`, `ws` (D-008); `@nestjs/config`, `class-validator`, `class-transformer` (checked environment variables); `reflect-metadata`, `rxjs` (required by Nest).
- Development: `typescript` 6 (ts-jest does not support 7 yet, so the desktop app's 7 is not used here); `jest`, `ts-jest`, `@nestjs/testing` (D-007); `oxlint` with `oxlint-tsgolint` (the linter Nest 12 ships with, with type-aware rules); `prettier`; `@nestjs/cli`, `@nestjs/schematics` (build); `ts-node` (lets Jest read `jest.config.ts`); `@types/*`.
- Tests run with `node --experimental-vm-modules`, as Nest 12's own template does, because its packages are ES modules.
Why: These are the smallest set that gives the spec's behaviour. The cost is an experimental Node flag in tests.
Also: the gateway reads raw WebSocket messages itself (no `@SubscribeMessage`), because Nest's built-in message handling expects JSON and our messages are binary.

## D-015: Meetings are stored in Postgres, through TypeORM
Date: 2026-12-20 · Status: Accepted

Context: Until now the backend kept nothing and the app saved files. We need accounts, search across meetings, and later summaries and Ask AI.
Decision: Postgres is the database and TypeORM is the access layer (migrations, not `synchronize`). The database stores users, meetings and transcript lines. Audio files are stored on the backend's disk; the database stores only the file name.
Why: Postgres and TypeORM were chosen by the user. Files stay out of the database so it stays small and fast.
Cost: The "nothing is stored" promise of the transcription spec no longer holds for the new meetings feature. Audio and text are still never written to logs.

## D-016: Users sign up with email and password and get a JWT
Date: 2026-12-20 · Status: Accepted (passwords use scrypt from Node, not argon2: no native package to build)

Decision: Email and password (hashed with scrypt). Login returns a short-lived access token (JWT, 1 hour) and a refresh token (30 days, stored hashed in the database). Every HTTP request and the WebSocket connection needs the access token.
Why: Simplest login that works for a desktop app and later for other clients. No third-party sign-in for now.
Cost: The app must store the refresh token on the computer (Electron `safeStorage`) and renew tokens.

## D-017: The app uploads the full audio when a meeting ends
Date: 2026-12-20 · Status: Accepted

Decision: Live transcription stays on the WebSocket. When recording stops, the app sends the meeting (title, notes, bookmarks, transcript) and the WAV file to the backend over HTTPS multipart, and the backend saves both.
Why: Keeps the streaming path as it is. One upload at the end is simpler than storing audio chunks during the meeting.
Cost: If the upload fails, the app keeps the meeting locally and retries later.

## D-018: Deleted meetings stay in a trash for 2 days
Date: 2026-12-25 · Status: Accepted

Decision: Delete sets `deletedAt` on the meeting (soft delete). The meeting and its audio file stay for `TRASH_DAYS` (default 2), during which the user can restore it or delete it forever. After that the backend removes the rows and the file, at start-up and every hour.
Why: Undo for a wrong click, and "delete forever" really removes the data. The user chose 2 days.
Cost: Audio of deleted meetings stays on disk for up to 2 days (plus up to an hour).

## D-019: Notes are written by the backend with a Groq chat model, automatically, in English
Date: 2026-12-25 · Status: Proposed

Decision: Notes are generated on the backend when a meeting is saved, one at a time, with a Groq chat model (default `llama-3.3-70b-versatile`; the final model is chosen after a measurement with a script, like D-013), and stored as JSON in the meeting. Long transcripts are noted in parts of about 10 minutes and joined by a last request. Notes are always in English (the user's choice).
Why: The Groq key already exists; running on the backend means other clients get notes too and the app does not have to stay open. The user chose automatic notes in English.
Cost: Uses the Groq free limit (it is shared with transcription). Notes can fail or be late when the limit is reached, so the status and a Try again button exist. The transcript is sent to Groq.

## D-020: "Ask" works on one meeting and the backend keeps no conversation
Date: 2026-12-25 · Status: Proposed

Decision: `POST /meetings/:id/ask` answers from the meeting's notes and transcript. The app sends the last messages each time; nothing about the conversation is stored. For long transcripts the best-matching parts are chosen by shared words, not by embeddings.
Why: Smallest thing that works and stores no extra personal data. Embeddings and a vector index (for asking across all meetings) are a larger step for later.
Cost: Word matching can miss a part that uses different words than the question. Chats are lost when the screen is closed.

## D-021: Transcribing a saved recording again uses the mixed file and one shared queue
Date: 2026-12-25 · Status: Proposed

Decision: The backend can transcribe a meeting's saved WAV again (`POST /meetings/:id/transcribe`). The saved file has the microphone and the meeting audio mixed in one track, so the new lines have track `mixed` ("Recording"), without "You" and "Others". The work runs in the same one-at-a-time queue as notes, skips silent parts like the app does (D-012), waits and retries a part that hits the provider's limit, and replaces the old transcript only when all parts are done.
Why: Recordings made while the backend was down (the 29-minute one) would otherwise stay without text forever. One queue keeps us inside the free limit.
Cost: A long recording takes minutes (about 1,740 audio seconds for 29 minutes, against a free budget of about 1,800 per hour). The speaker labels are lost for re-runs. The audio is sent to Groq again.
