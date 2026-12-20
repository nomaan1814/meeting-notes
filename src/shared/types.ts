// Types used by both the main process and the window.

export interface AudioSources {
  mic: boolean;
  system: boolean; // what you hear: the others in a meeting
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
}

export interface MeetingWithAudio extends Meeting {
  wav: Uint8Array<ArrayBuffer>;
}

export interface RecorderApi {
  start(sources: AudioSources): Promise<void>;
  pause(paused: boolean): Promise<void>;
  /** Stops, saves, and returns the new meeting's id */
  stop(info: MeetingInput): Promise<string>;
}

export interface MeetingsApi {
  list(): Promise<Meeting[]>;
  get(id: string): Promise<MeetingWithAudio>;
  update(id: string, changes: Partial<MeetingInput>): Promise<void>;
  showInFolder(id: string): Promise<void>;
}
