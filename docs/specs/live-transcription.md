# Spec: Live transcription in the desktop app

| | |
|---|---|
| **Status** | Approved by request (2026-12-20) |
| **Code** | `src/main/transcription/`, `src/main/recording-session.ts` |
| **Backend contract** | [server/docs/specs/transcription.md](../../server/docs/specs/transcription.md) |

## Goal

While recording, send audio to the backend every 30 seconds and show the text as it arrives. Keep the transcript with the meeting.

## Behaviour

- Recording starts as before. If the backend is not reachable, recording still works and the audio is saved. The transcript shows why it is missing.
- Every 30 seconds of recorded time (pause time does not count) the app takes the audio of each track recorded since the last cut. The mic is "You" and the meeting audio is "Others".
- A track is **not sent** when nobody is speaking on it (D-012 in `server/decision.md`) or when it is under 1 second long.
- Each sent chunk uses the backend's format: 1 byte track, 4 bytes sequence, then 16 kHz mono 16-bit audio.
- Replies are matched by sequence and track, shown in order, and may arrive in any order.
- When recording stops, the audio left over is sent too. The app waits for the replies (up to 70 seconds) before saving the meeting.
- A chunk that fails (backend error, lost connection, no reply) shows as a gap with the reason. It is saved that way.
- The transcript is saved with the meeting and shown on its notes screen. Clicking a time jumps the audio there. Search on Home also looks in transcripts.
- The backend address is `ws://127.0.0.1:3000/transcription`, or the `MEETING_NOTES_BACKEND_URL` environment variable.

## Acceptance criteria

- **AC-1:** Frames are encoded as 1 byte track (0 mic, 1 system), 4 bytes big-endian sequence, then the audio.
- **AC-2:** Silent audio, and audio shorter than 1 second, is not sent.
- **AC-10:** If the microphone track only repeats the meeting audio (their volume rises and falls together), the microphone track is not sent.
- **AC-3:** Each window uses the next sequence number, for both tracks. Windows with no audio (paused) use none.
- **AC-4:** A reply is shown as a line for its sequence and track, with the start time of its window.
- **AC-5:** A backend error reply becomes a line that carries the error message.
- **AC-6:** If the backend cannot be reached, chunks become error lines and recording is not interrupted.
- **AC-7:** If the connection closes with chunks waiting, those chunks become error lines.
- **AC-8:** On stop, the last audio is sent and the app waits for the replies; chunks still waiting after the time limit become error lines.
- **AC-9:** Saved transcripts are in order (sequence, then mic before system), and older meetings without one still open.

## Not in scope

- Re-sending failed chunks later, speaker names beyond You and Others, settings for the address or silence level (the level is a constant in `silence.ts` and may need tuning on real recordings).
