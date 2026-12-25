/** Where the backend is. Override with MEETING_NOTES_BACKEND_URL, for example http://127.0.0.1:5000 */
export const BACKEND_URL = (process.env.MEETING_NOTES_BACKEND_URL ?? 'http://127.0.0.1:5000').replace(/\/+$/, '');

/** The live transcription connection lives on the same server */
export const TRANSCRIPTION_URL = `${BACKEND_URL.replace(/^http/, 'ws')}/transcription`;
