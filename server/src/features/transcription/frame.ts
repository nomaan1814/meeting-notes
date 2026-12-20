import type { ErrorCode } from './errors';
import type { Track } from './messages';

/** 1 byte track + 4 bytes sequence */
export const HEADER_BYTES = 5;

const TRACKS: Record<number, Track> = { 0: 'mic', 1: 'system' };

export interface Frame {
  track: Track;
  sequence: number;
  audio: Buffer;
}

export type FrameResult =
  | { ok: true; frame: Frame }
  | { ok: false; code: ErrorCode; sequence: number | null; track: Track | null };

/** Reads one binary message from the app. Does not touch the audio. */
export function parseFrame(data: Buffer, maxAudioBytes: number): FrameResult {
  // A header and at least one 16-bit sample
  if (data.length < HEADER_BYTES + 2) {
    return { ok: false, code: 'invalid_chunk', sequence: null, track: null };
  }

  const sequence = data.readUInt32BE(1);
  const track = TRACKS[data.readUInt8(0)] ?? null;
  const audio = data.subarray(HEADER_BYTES);

  if (!track) return { ok: false, code: 'invalid_chunk', sequence, track };
  if (audio.length > maxAudioBytes) return { ok: false, code: 'too_large', sequence, track };
  if (audio.length % 2 !== 0) return { ok: false, code: 'invalid_chunk', sequence, track };

  return { ok: true, frame: { track, sequence, audio } };
}
