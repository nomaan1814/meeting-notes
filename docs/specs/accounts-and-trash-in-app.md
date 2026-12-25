# Spec: Accounts, stored meetings and trash in the desktop app

| | |
|---|---|
| **Status** | Implemented |
| **Code** | `src/main/api/`, `src/main/sync.ts`, `src/main/storage/local.ts`, `src/renderer/src/views/{auth,trash,home,notes}.ts` |
| **Backend contract** | [server/docs/specs/meetings-and-accounts.md](../../server/docs/specs/meetings-and-accounts.md) |

## Behaviour

- Nothing but the sign-in screen is shown until someone is signed in. Creating an account signs the user in.
- The login is kept between launches (refresh token, encrypted with the system keyring). If the system has no keyring, nothing is kept and the user signs in each time.
- All requests to the backend are made by the main process. The window never sees tokens.
- When a request is refused because the access token ran out, the app renews the login once and repeats the request. If renewing fails, the user is sent to the sign-in screen.
- Home lists the user's meetings from the backend. Search (title, notes, transcript) is done by the backend.
- When recording stops, the app uploads the audio and the transcript. If that fails, the meeting is saved on this computer, and uploaded after the next sign-in or app start. Recordings made before accounts existed are uploaded the same way. After a successful upload the local files move to `My Recordings/uploaded`; nothing is deleted.
- **Delete** on a meeting moves it to **Recently deleted**. There the user can **Restore**, **Delete forever** (asks first) or **Empty trash** (asks first). Each item says when it will be removed (2 days after deletion).

## Acceptance criteria

- **AC-1:** Without a login, only the sign-in screen is shown, and the menu is hidden.
- **AC-2:** A wrong email or password shows the server's message without technical prefixes.
- **AC-3:** After sign-in the user's own meetings are listed, and search returns only matches.
- **AC-4:** An expired access token is renewed once, and several requests that fail together share one renewal (a refresh token is never used twice).
- **AC-5:** If the login cannot be renewed, the app signs out and shows the sign-in screen.
- **AC-6:** If the upload after recording fails, the meeting is kept on this computer and the user is told.
- **AC-7:** Delete moves a meeting to Recently deleted; it leaves Home and its audio stays until it is deleted forever or expires.
- **AC-8:** Restore returns it to Home; Delete forever and Empty trash remove it (after a confirmation).
- **AC-10:** Deleting forever (or emptying the trash) also removes the copy kept in `My Recordings/uploaded`, if there is one. Meetings that were never kept locally are not affected. A meeting removed by the 2-day expiry on the backend keeps its local copy, because the app is not told about it.
- **AC-9:** The live transcription connection uses a fresh access token each time it connects.
