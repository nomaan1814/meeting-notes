# Rules for this project

Applies to the desktop app (this folder) and the backend (`server/`). The backend has more rules in `server/AGENTS.md`.

## Never

- **Read, print, copy or search the contents of any `.env` file** (`.env`, `.env.local`, ...). They hold secrets (API keys, database password, login secret). Only `.env.example` may be read. To change a setting, tell the user which line to add, or append a new line without reading the file.
- Commit or push without the user asking.
- Send the user's own recordings to an outside service without telling them first.
