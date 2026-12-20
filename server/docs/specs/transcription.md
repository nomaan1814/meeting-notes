# Spec: Transcription

| | |
|---|---|
| **Status** | Implemented (2026-12-20) |
| **Feature folder** | `src/features/transcription` |
| **Owner** | Not assigned |
| **Last updated** | 2026-12-20 |

## Problem

While a meeting is being recorded, the desktop app needs the words that were said, soon after they are said, and needs to know which were said by the user and which by the others. Only the backend holds the Groq key, so the app sends audio to the backend and gets text back.

## Goals

- Accept audio chunks from the desktop app over a WebSocket while recording.
- Keep the user's microphone and the meeting audio as **two separate tracks**, so the text can be labelled "You" and "Others".
- Turn each chunk into text with Groq and send the text back on the same connection.
- Keep the Groq key on the backend only.
- Store nothing: audio and text are passed on and dropped.

## Not in scope

- Notes, summaries and questions (separate features).
- Real streaming. Groq takes a finished clip per request, so text arrives after each chunk, not word by word.
- Telling apart several people on the same track (for example, three people in the meeting). The two tracks only separate "You" from "Others".
- Joining chunks into one transcript, merging the two tracks by time, and fixing words cut at a chunk boundary. The app does that. A fixed 30-second cut can split a word, and that is accepted for version 1.
- Saving anything: no database, no files.
- Users, accounts and login. The backend listens only on this computer by default (see Limits and rules).
- Audio in any format other than the one below.
- Detecting silence. The app skips a track when nobody is speaking on it (D-012), so the backend never sees those chunks. The backend does not check for silence.
- Choosing the language. Groq detects it.

## How it behaves

### Connection

The app opens a WebSocket to `ws://<host>:<port>/transcription`. It stays open for one recording.

### Audio chunks (app → backend)

One binary message is one chunk from one track:

| Bytes | Meaning |
|---|---|
| 1 | Track: `0` = your microphone ("You"), `1` = meeting audio ("Others") |
| 4 | Sequence number, unsigned, big-endian, chosen by the app. The mic chunk and the meeting chunk for the same 30 seconds use the same number. |
| the rest | Audio: **PCM, signed 16-bit little-endian, mono, 16 kHz**, no header. About 30 seconds is about 960,000 bytes. |

If the user records only one source, the app sends only that track.

### Replies (backend → app)

Text messages in JSON. Each chunk gets exactly one reply, which repeats the chunk's `sequence` and `track`.

```json
{ "type": "transcript", "sequence": 7, "track": "mic", "text": "Yes, I'll share it Friday." }
{ "type": "error", "sequence": 7, "track": "system", "code": "rate_limited", "message": "Too many requests. Try again shortly." }
```

Replies can arrive in any order, because chunks are processed at the same time. The app uses `sequence` and `track` to put them back. A chunk with no speech gets a transcript with `"text": ""`. For an error where no chunk can be identified (a text message, a message too short to hold a header), `sequence` and `track` are `null`.

### What the backend does with a chunk

1. Checks the message (header, track, size, whole samples).
2. Adds a 44-byte WAV header (16 kHz, mono, 16-bit) to the audio.
3. Sends it to Groq as `multipart/form-data` with the fields `file` (the WAV) and `model`, and the header `Authorization: Bearer <key>`. No language is sent.
4. Sends the returned `text` to the app (the `text` field of Groq's JSON answer; the test script confirms this shape).

If Groq fails with a network error or a 5xx answer, the backend waits `RETRY_DELAY_MS` and tries **once more**. It does not retry a 429, any other 4xx, or a timeout.

### Interface

| Direction | Name | Shape |
|---|---|---|
| In | Binary message | 1 byte track, 4 bytes sequence, then 2 to `MAX_CHUNK_BYTES` bytes of audio (even length) |
| Out | `transcript` | `{ type, sequence, track, text }` with `track` as `"mic"` or `"system"` |
| Out | `error` | `{ type, sequence, track, code, message }` |

### Errors

None of these close the connection. The app can keep sending chunks.

| What goes wrong | `code` | What the app sees |
|---|---|---|
| Message too short, unknown track, or audio of odd length | `invalid_chunk` | "Audio chunk is not valid." |
| Audio larger than `MAX_CHUNK_BYTES` | `too_large` | "Audio chunk is too large." |
| App sends a text message | `invalid_message` | "Send audio as binary messages." |
| More than `MAX_IN_FLIGHT` chunks waiting | `too_busy` | "Too many chunks at once." |
| Groq answers 429 | `rate_limited` | "Too many requests. Try again shortly." |
| Groq answers another 4xx, or still fails after the retry | `provider_failed` | "Transcription service failed." |
| Groq takes longer than `TRANSCRIPTION_TIMEOUT_MS` | `timeout` | "Transcription took too long." |

Messages never include Groq's own error text.

## Limits and rules

- Audio per chunk: up to `MAX_CHUNK_BYTES` (1,920,000 bytes, which is 60 seconds). This keeps memory use and waiting time bounded. Groq accepts files up to 25 MB on the free tier, and a 60-second chunk is about 1.9 MB.
- At most `MAX_IN_FLIGHT` (6) chunks per connection are processed at once. Six allows three 30-second windows with two tracks each.
- The backend listens on `127.0.0.1` by default. There is no login, so if `HOST` is changed to anything else, it logs a warning at start-up that anyone who can reach it can use the Groq key.
- **Groq free-tier limits are small.** Groq's docs list one table for the Whisper models: 10 requests per minute, 100 per day, 1,800 audio seconds per hour and 7,200 per day. It is unclear whether that table is the free plan or the paid one, and other websites quote much higher numbers. Every request counts as at least 10 seconds. With two tracks, a meeting makes 4 requests a minute and uses 2 audio seconds per second of meeting, so at the lowest numbers the free plan covers roughly 25 minutes of meeting a day. See Q2.
- **Privacy:** audio and text are never written to disk and never logged. Logs may contain the connection id, sequence, track, byte count, duration in milliseconds and error code.

## Acceptance criteria

- **AC-1:** Given an open connection, when a valid chunk is sent and Groq returns text, then the app receives `{ type: "transcript", sequence, track, text }` with that text.
- **AC-2:** Every reply carries the same `sequence` and `track` as its chunk. A mic chunk and a meeting chunk with the same sequence get two separate replies.
- **AC-3:** The request to Groq is `multipart/form-data` with `model` set from config, no language field, a `file` that is a WAV (header says 16000 Hz, 1 channel, 16 bits) holding exactly the audio bytes received (without the 5-byte prefix), and the header `Authorization: Bearer <GROQ_API_KEY>`.
- **AC-4:** A message shorter than 7 bytes, a message with a track other than 0 or 1, or audio of odd length gets an `invalid_chunk` error and is not sent to Groq.
- **AC-5:** Audio larger than `MAX_CHUNK_BYTES` gets a `too_large` error and is not sent to Groq.
- **AC-6:** A text message from the app gets an `invalid_message` error.
- **AC-7:** When Groq answers 429, the app gets `rate_limited` and the backend makes exactly one request. For any other 4xx, the app gets `provider_failed` and the backend makes exactly one request. In neither case does the message contain Groq's response text.
- **AC-8:** When Groq fails with a network error or a 5xx, the backend waits `RETRY_DELAY_MS` and tries once more. If the second try succeeds, the app gets the transcript. If it fails too, the app gets `provider_failed`. There are never more than two requests for one chunk.
- **AC-9:** When Groq does not answer within `TRANSCRIPTION_TIMEOUT_MS`, the app gets `timeout`, and the backend does not retry.
- **AC-10:** With `MAX_IN_FLIGHT` chunks already waiting, an extra chunk gets `too_busy`, and the waiting chunks still complete normally.
- **AC-11:** After an error reply, the connection stays open, and the next valid chunk is transcribed.
- **AC-12:** While chunks are processed, the logs contain no audio bytes and no transcript text. They may contain sequence, track, byte count and duration.
- **AC-13:** The backend does not start when `GROQ_API_KEY` is missing or empty.
- **AC-14:** If the app disconnects while chunks are waiting, their results are dropped and the backend keeps running and serving other connections.
- **AC-15:** Processing a chunk writes no files.
- **AC-16:** When `HOST` is not a loopback address, the backend logs a warning at start-up that there is no authentication.

## Configuration

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GROQ_API_KEY` | Yes | | Key for Groq |
| `GROQ_TRANSCRIPTION_MODEL` | No | `whisper-large-v3` | Model used for transcription |
| `TRANSCRIPTION_TIMEOUT_MS` | No | `55000` | Give up on Groq after this long |
| `RETRY_DELAY_MS` | No | `1000` | Wait before the one retry |
| `HOST` | No | `127.0.0.1` | Address to listen on |
| `PORT` | No | `5000` | Port to listen on |
| `MAX_CHUNK_BYTES` | No | `1920000` | Largest audio accepted in one chunk |
| `MAX_IN_FLIGHT` | No | `6` | Chunks processed at once per connection |

## Open questions

None.

## Resolved questions

| Question | Answer (2026-12-20) |
|---|---|
| Does the model work? | Yes. A real recording returned HTTP 200 with a `text` field; 8 minutes of audio took 2.7 seconds. |
| Free limits too small? | Measured: 1,800 audio seconds an hour and 100 requests a day. The app will skip tracks with no speech, so it sends fewer chunks (D-012). A paid plan stays possible later. |
| Which provider? | Groq (D-011). OpenRouter's audio models need a paid balance (HTTP 402 when tested). |
| How does the app prove it may connect? | Nothing for now. Listen on this computer only and warn otherwise. Add a token in a later spec. |
| Speaker labels? | Yes. Two tracks, "You" and "Others". |
| Language? | Auto-detect, with the more accurate `whisper-large-v3` model (D-013). On a real Hindi and English recording, turbo produced wrong-script text; v3 produced readable text. A language option can be added later. |
| Retries? | Retry once automatically, on network errors and 5xx only. |
| Words cut at chunk edges? | Accepted for version 1. |

## Decisions

- D-005: audio goes from the app over WebSocket
- D-006: multipart WAV (the provider part is replaced by D-011)
- D-008: plain WebSocket, not Socket.IO
- D-009: two tracks with a 5-byte header
- D-010: retry once on network errors and 5xx
- D-011: Groq for transcription
- D-012: the app skips silent tracks
- D-013: model is whisper-large-v3
