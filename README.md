# Meeting Notes

Records meetings on Linux (your mic and the meeting audio) and keeps notes.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app, reloading as you edit |
| `npm start` | Build and run the app as it will ship |
| `npm run typecheck` | Check types |
| `npm test` | Run tests |
| `npm run dist` | Build the `.deb` package into `dist/` |

## Structure

```
src/
  main/              Main process (has system access)
    index.ts         Entry point
    window.ts        Creates the window
    ipc.ts           Handles requests from the window
    audio/           Recording and WAV encoding
    storage/         Saving and loading meetings
  preload/           The safe bridge between main and window
  renderer/          What you see
    index.html
    src/views/       One file per screen
    src/lib/         Small helpers
  shared/            Types and constants used on both sides
tests/               Automated tests
```

Recording needs PipeWire (`pw-record`). Meetings are saved in `Music/My Recordings`.


## Backend

The app needs the backend in `server/` (Postgres, login, transcription). See `server/README.md`. It looks for it at `http://127.0.0.1:5000`; change that with `MEETING_NOTES_BACKEND_URL`.
