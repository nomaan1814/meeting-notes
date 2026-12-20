import { describe, expect, it } from 'vitest';
import { hasSpeech } from '../src/main/transcription/silence';
import { silence, tone } from './support';

describe('hasSpeech', () => {
  it('is false for silence', () => {
    expect(hasSpeech(silence(5))).toBe(false);
  });

  it('is false for quiet room noise', () => {
    expect(hasSpeech(tone(5, 60))).toBe(false);
  });

  it('is true for a clearly audible voice-level sound', () => {
    expect(hasSpeech(tone(2, 3000))).toBe(true);
  });

  it('is false for a very short click', () => {
    const audio = Buffer.concat([silence(2), tone(0.08), silence(2)]);
    expect(hasSpeech(audio)).toBe(false);
  });

  it('is true when speech is only a small part of a long window', () => {
    const audio = Buffer.concat([silence(20), tone(1), silence(9)]);
    expect(hasSpeech(audio)).toBe(true);
  });
});

import { isEcho } from '../src/main/transcription/silence';

/** Speech-like sound: noise whose volume rises and falls */
function speechLike(seconds: number, seed: number): Buffer {
  const n = Math.round(seconds * 16000);
  const pcm = Buffer.alloc(n * 2);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    const noise = (x / 0x7fffffff) * 2 - 1;
    const env = 0.5 + 0.5 * Math.sin((2 * Math.PI * i) / (16000 * (0.4 + (seed % 3) * 0.5)));
    pcm.writeInt16LE(Math.round(noise * 8000 * env * env), i * 2);
  }
  return pcm;
}

function quieter(pcm: Buffer, factor: number): Buffer {
  const out = Buffer.alloc(pcm.length);
  for (let i = 0; i < pcm.length; i += 2) out.writeInt16LE(Math.round(pcm.readInt16LE(i) * factor), i);
  return out;
}

describe('isEcho', () => {
  it('AC-10: is true when the mic hears a quieter copy of the speakers', () => {
    const system = speechLike(10, 1);
    expect(isEcho(quieter(system, 0.3), system)).toBe(true);
  });

  it('AC-10: is false when two different people talk', () => {
    expect(isEcho(speechLike(10, 2), speechLike(10, 3))).toBe(false);
  });
});
