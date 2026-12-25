// Types used by both the main process and the window.

export interface AudioSources {
  mic: boolean;
  system: boolean; // what you hear: the others in a meeting
}

/** The two tracks of a live recording */
export type LiveTrack = 'mic' | 'system';
/** A transcript line can also come from a saved recording transcribed again, with both tracks mixed */
export type Track = LiveTrack | 'mixed';

/** One piece of the transcript: what one track said in one 30-second window */
export interface TranscriptLine {
  sequence: number;
  startSeconds: number; // where its window starts, in recorded time
  track: Track;
  text: string;
  /** Set instead of text when this piece could not be transcribed */
  error?: string;
}

export type TranscriptState = 'connecting' | 'live' | 'unavailable' | 'finishing';

export interface TranscriptStatus {
  state: TranscriptState;
  message?: string;
}

/** What the user can write about a meeting */
export interface MeetingInput {
  title: string;
  notes: string;
  bookmarks: number[]; // seconds from the start
}

export type AiNotesStatus = 'pending' | 'generating' | 'ready' | 'failed' | 'skipped';
export type MeetingTranscriptStatus = 'ready' | 'missing' | 'transcribing' | 'failed';

/** The notes written by the AI */
export interface AiNotes {
  title: string;
  summary: string;
  keyPoints: string[];
  decisions: Array<{ text: string; at: number | null }>;
  actionItems: Array<{
    task: string;
    owner: string | null;
    due: string | null;
    at: number | null;
  }>;
  openQuestions: string[];
}

/** A meeting as shown in lists */
export interface Meeting extends MeetingInput {
  id: string;
  createdAt: string; // ISO date
  seconds: number;
  aiNotesStatus: AiNotesStatus;
  transcriptStatus: MeetingTranscriptStatus;
  /** While "transcribe again" runs */
  transcribeDone?: number;
  transcribeTotal?: number;
  /** Meetings in the trash only: when it was deleted and when it will be removed for good */
  deletedAt?: string;
  purgeAt?: string;
}

/** A meeting with its transcript and AI notes, without the audio */
export interface MeetingDetails extends Meeting {
  transcript: TranscriptLine[];
  aiNotes: AiNotes | null;
}

export interface MeetingWithAudio extends MeetingDetails {
  wav: Uint8Array<ArrayBuffer>;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface User {
  id: string;
  email: string;
}

export interface AuthApi {
  /** The signed-in user, or null if nobody is */
  current(): Promise<User | null>;
  signup(email: string, password: string): Promise<User>;
  login(email: string, password: string): Promise<User>;
  logout(): Promise<void>;
  /** Called when the session ends by itself (the saved login stopped working) */
  onSignedOut(callback: () => void): () => void;
}

/** What happened when a recording was stopped */
export type StopResult =
  | { id: string; message?: undefined }
  /** The meeting could not be uploaded. It is saved on this computer and will be uploaded later. */
  | { id: null; message: string };

export interface RecorderApi {
  start(sources: AudioSources): Promise<void>;
  pause(paused: boolean): Promise<void>;
  /** Stops, waits for the transcript, saves, and returns the new meeting's id */
  stop(info: MeetingInput): Promise<StopResult>;
}

export interface TranscriptApi {
  /** Returns a function that stops listening */
  onLine(callback: (line: TranscriptLine) => void): () => void;
  onStatus(callback: (status: TranscriptStatus) => void): () => void;
}

export interface MeetingsApi {
  /** Newest first. `search` looks in titles, notes and transcripts. */
  list(search?: string): Promise<Meeting[]>;
  get(id: string): Promise<MeetingWithAudio>;
  /** Like get, without the audio. Cheap enough to repeat every few seconds. */
  details(id: string): Promise<MeetingDetails>;
  /** Write the AI notes again */
  generateNotes(id: string): Promise<void>;
  /** Transcribe the saved audio again (the notes follow) */
  transcribeAgain(id: string): Promise<void>;
  /** Ask a question about the meeting. `history` is the earlier messages of this chat. */
  ask(id: string, question: string, history: ChatMessage[]): Promise<string>;
  update(id: string, changes: Partial<Pick<MeetingInput, 'title' | 'notes'>>): Promise<void>;
  /** Moves to the trash */
  remove(id: string): Promise<void>;
  trash(): Promise<Meeting[]>;
  restore(id: string): Promise<void>;
  deleteForever(id: string): Promise<void>;
  emptyTrash(): Promise<void>;
}
