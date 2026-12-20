import { audio } from '../../../test/support/transcription';
import { toWav } from './wav';

describe('toWav', () => {
  it('adds a 16 kHz, mono, 16-bit header and keeps the audio unchanged', () => {
    const pcm = audio(6);
    const wav = toWav(pcm);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(16000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(6);
    expect(wav.subarray(44)).toEqual(pcm);
  });
});
