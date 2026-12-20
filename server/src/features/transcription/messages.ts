import type { ErrorCode } from './errors';

export type Track = 'mic' | 'system';

export interface TranscriptMessage {
  type: 'transcript';
  sequence: number;
  track: Track;
  text: string;
}

export interface ErrorMessage {
  type: 'error';
  sequence: number | null;
  track: Track | null;
  code: ErrorCode;
  message: string;
}

export type ServerMessage = TranscriptMessage | ErrorMessage;
