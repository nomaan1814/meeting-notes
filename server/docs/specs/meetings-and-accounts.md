# Spec: Accounts and stored meetings

| | |
|---|---|
| **Status** | Implemented (backend) |
| **Code** | `src/features/auth/`, `src/features/meetings/`, `src/database/` |
| **Decisions** | D-015, D-016, D-017 |

## Goal

Users have accounts. Their meetings (title, notes, bookmarks, transcript, audio file name) are stored in Postgres and the audio file on the backend's disk. The desktop app lists, opens, edits and searches meetings from the backend.

## Data

- **users**: id (uuid), email (unique, lowercase), passwordHash, createdAt.
- **refresh_tokens**: id, userId, tokenHash, expiresAt, revokedAt.
- **meetings**: id (uuid), userId, title, notes, bookmarks (int[] seconds), seconds, audioFileName, createdAt.
- **transcript_lines**: id, meetingId, sequence, track (`mic` | `system`), startSeconds, text, error (nullable).
- Deleting a user deletes their meetings, lines and audio files.

## Interfaces

HTTP (base `http://127.0.0.1:5000`):

| Method and path | Purpose |
|---|---|
| `POST /auth/signup` `{email, password}` | Create account, returns tokens |
| `POST /auth/login` `{email, password}` | Returns `{accessToken, refreshToken}` |
| `POST /auth/refresh` `{refreshToken}` | New access token and refresh token (the old one stops working) |
| `POST /auth/logout` `{refreshToken}` | Revokes the refresh token |
| `POST /meetings` (multipart: `audio` WAV, `data` JSON) | Save a meeting |
| `GET /meetings?search=` | The user's meetings, newest first; search looks in title, notes and transcript |
| `GET /meetings/:id` | One meeting with its transcript |
| `PATCH /meetings/:id` `{title?, notes?}` | Edit |
| `GET /meetings/:id/audio` | The WAV file (supports range requests so the player can seek) |
| `DELETE /meetings/:id` | Move the meeting to the trash |
| `GET /meetings/trash` | The user's meetings in the trash, newest deleted first (each has `deletedAt`) |
| `POST /meetings/:id/restore` | Take a meeting out of the trash |
| `DELETE /meetings/:id/permanent` | Remove a meeting in the trash for good, with its audio file |
| `DELETE /meetings/trash` | Remove everything in the user's trash for good |

WebSocket `/transcription`: the connection must send `?token=<accessToken>`. A missing or invalid token closes the connection with code 4401 before any audio is accepted. Everything else in `transcription.md` is unchanged.

## Acceptance criteria

- **AC-1:** Signup creates a user; a second signup with the same email (any letter case) fails with 409.
- **AC-2:** Passwords are at least 8 characters and stored only as a scrypt hash.
- **AC-3:** Login with a wrong email or password fails with 401 and the same message for both.
- **AC-4:** An access token expires after 1 hour. A refresh token works once and expires after 30 days.
- **AC-5:** Reusing a refresh token that was already used revokes all that user's refresh tokens.
- **AC-6:** All `/meetings` routes and the WebSocket reject requests without a valid access token (401, or close code 4401).
- **AC-7:** A user can only see, edit, play and delete their own meetings. Another user's meeting returns 404.
- **AC-8:** Saving a meeting writes the audio file under a random name, then the database rows in one transaction. If the database fails, the file is removed.
- **AC-9:** Uploads that are not a 16 kHz mono 16-bit WAV, or are over 500 MB, are rejected with 400 or 413.
- **AC-10:** `GET /meetings?search=` matches title, notes and transcript text, case-insensitively, only among the user's meetings.
- **AC-11:** The audio endpoint supports range requests.
- **AC-12:** Deleting a meeting moves it to the trash: it leaves the list, search, details and audio, and its audio file stays. Restore brings it back. "Delete forever" and "empty trash" remove the rows and the audio file, and only work on meetings that are in the trash.
- **AC-15:** A meeting that has been in the trash for more than `TRASH_DAYS` (default 2) is removed for good, with its file. This runs at start-up and then every hour. Newer ones stay.
- **AC-16:** The trash is private: other users cannot list, restore or delete it.
- **AC-13:** The database schema is created only by migrations; `synchronize` is off.
- **AC-14:** Passwords, tokens, audio and transcript text are never logged.

## Settings

| Variable | Required | Default |
|---|---|---|
| `DATABASE_URL` | Yes | none |
| `JWT_SECRET` | Yes | none (at least 32 characters) |
| `AUDIO_DIR` | No | `./data/audio` |
| `TRASH_DAYS` | No | `2` |
| `ACCESS_TOKEN_MINUTES` | No | `60` |
| `REFRESH_TOKEN_DAYS` | No | `30` |
| `MAX_AUDIO_BYTES` | No | `500000000` |

## Desktop app changes (separate spec after this one is approved)

Login and signup screen, token storage with Electron `safeStorage`, meetings loaded from the backend, upload when recording stops with local retry, the WebSocket opened with the token. Existing local meetings in `~/Music/My Recordings` are offered for upload once.

## Open questions

- Is a password-reset email needed? Not in this version (no email sending).
- Limits per user (storage, number of meetings)? None in this version.
