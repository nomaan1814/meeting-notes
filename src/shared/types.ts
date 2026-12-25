// Types used by both the main process and the window.

export interface AudioSources {
  mic: boolean;
  system: boolean; // what you hear: the others in a meeting
}

export type Track = 'mic' | 'system';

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

/** A meeting as shown in lists */
export interface Meeting extends MeetingInput {
  id: string;
  createdAt: string; // ISO date
  seconds: number;
  /** Meetings in the trash only: when it was deleted and when it will be removed for good */
  deletedAt?: string;
  purgeAt?: string;
}

export interface MeetingWithAudio extends Meeting {
  transcript: TranscriptLine[];
  wav: Uint8Array<ArrayBuffer>;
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
  update(id: string, changes: Partial<Pick<MeetingInput, 'title' | 'notes'>>): Promise<void>;
  /** Moves to the trash */
  remove(id: string): Promise<void>;
  trash(): Promise<Meeting[]>;
  restore(id: string): Promise<void>;
  deleteForever(id: string): Promise<void>;
  emptyTrash(): Promise<void>;
}
