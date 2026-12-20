import { describe, expect, it } from 'vitest';
import { mix, toWav } from '../src/main/audio/wav';

const pcm = (...samples: number[]) => Buffer.from(new Int16Array(samples).buffer);

describe('mix', () => {
  it('adds tracks together and keeps the longer length', () => {
    expect(mix([pcm(100, 200), pcm(1, 2, 3)])).toEqual(pcm(101, 202, 3));
  });

  it('clips instead of overflowing', () => {
    expect(mix([pcm(30000, -30000), pcm(30000, -30000)])).toEqual(pcm(32767, -32768));
  });

  it('returns nothing when there is no audio', () => {
    expect(mix([])).toHaveLength(0);
  });
});

describe('toWav', () => {
  it('adds a 16 kHz WAV header', () => {
    const wav = toWav(pcm(1, 2));
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.readUInt32LE(40)).toBe(4);
    expect(wav).toHaveLength(48);
  });
});
