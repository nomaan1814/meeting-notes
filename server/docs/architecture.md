# Architecture

## Big picture

```
Electron app ──(WebSocket: audio every 30 s)──► Backend (NestJS)
             ◄──(text for each chunk)───────────       │
                                                       │ HTTPS, multipart WAV
                                                       ▼
                                                  Groq
```

- The app records the mic and the meeting audio and keeps meetings on the user's computer.
- The backend holds the API key and does the work that needs it.
- Audio is not stored by the backend. It is passed on and dropped.

## Planned features

| Feature | Folder | Status |
|---|---|---|
| Transcription: audio in, text out | `src/features/transcription` | Implemented: [transcription](specs/transcription.md) |
| Notes: summary, decisions, action items | `src/features/notes` | Later |
| Questions: ask about one or many meetings | `src/features/questions` | Later |

Each one starts with a spec in `specs/`.

## Rules that keep this shape

- One folder per feature (see `../AGENTS.md`).
- Features talk to each other only through exported services.
- Outside services are used through a small client class, so tests can use a fake.

Update this file whenever a feature is added or the flow above changes.
