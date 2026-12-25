import { audio, frame } from '../../../test/support/transcription';
import { parseFrame } from './frame';

const MAX = 1000;

describe('parseFrame', () => {
  it('reads track, sequence and audio', () => {
    const result = parseFrame(frame(1, 258, audio(4)), MAX);
    expect(result).toEqual({
      ok: true,
      frame: { track: 'system', sequence: 258, audio: audio(4) },
    });
  });

  it('reads track 0 as the microphone', () => {
    const result = parseFrame(frame(0, 0, audio(2)), MAX);
    expect(result.ok && result.frame.track).toBe('mic');
  });

  it('AC-4: rejects a message shorter than 7 bytes', () => {
    expect(parseFrame(Buffer.alloc(6), MAX)).toEqual({
      ok: false,
      code: 'invalid_chunk',
      sequence: null,
      track: null,
    });
    expect(parseFrame(Buffer.alloc(0), MAX)).toMatchObject({ ok: false, code: 'invalid_chunk' });
  });

  it('AC-4: rejects an unknown track but still reports the sequence', () => {
    expect(parseFrame(frame(2, 9, audio(4)), MAX)).toEqual({
      ok: false,
      code: 'invalid_chunk',
      sequence: 9,
      track: null,
    });
  });

  it('AC-4: rejects audio of odd length', () => {
    expect(parseFrame(frame(0, 5, audio(3)), MAX)).toEqual({
      ok: false,
      code: 'invalid_chunk',
      sequence: 5,
      track: 'mic',
    });
  });

  it('AC-5: rejects audio larger than the maximum', () => {
    expect(parseFrame(frame(0, 5, audio(MAX + 2)), MAX)).toEqual({
      ok: false,
      code: 'too_large',
      sequence: 5,
      track: 'mic',
    });
  });

  it('accepts audio of exactly the maximum', () => {
    expect(parseFrame(frame(0, 5, audio(MAX)), MAX).ok).toBe(true);
  });
});
