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

export interface Meeting extends MeetingInput {
  id: string; // the .wav file name
  createdAt: string; // ISO date
  seconds: number;
  transcript: TranscriptLine[];
}

export interface MeetingWithAudio extends Meeting {
  wav: Uint8Array<ArrayBuffer>;
}

export interface RecorderApi {
  start(sources: AudioSources): Promise<void>;
  pause(paused: boolean): Promise<void>;
  /** Stops, waits for the transcript, saves, and returns the new meeting's id */
  stop(info: MeetingInput): Promise<string>;
}

export interface TranscriptApi {
  /** Returns a function that stops listening */
  onLine(callback: (line: TranscriptLine) => void): () => void;
  onStatus(callback: (status: TranscriptStatus) => void): () => void;
}

export interface MeetingsApi {
  list(): Promise<Meeting[]>;
  get(id: string): Promise<MeetingWithAudio>;
  update(id: string, changes: Partial<MeetingInput>): Promise<void>;
  showInFolder(id: string): Promise<void>;
}
