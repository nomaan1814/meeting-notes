import { hasSpeech } from './speech';

const tone = (seconds: number, amplitude: number): Buffer => {
  const pcm = Buffer.alloc(Math.round(seconds * 16000) * 2);
  for (let i = 0; i < pcm.length / 2; i++)
    pcm.writeInt16LE(Math.round(amplitude * Math.sin((2 * Math.PI * 440 * i) / 16000)), i * 2);
  return pcm;
};

describe('hasSpeech', () => {
  it('is false for silence and room noise, true for a clear sound', () => {
    expect(hasSpeech(Buffer.alloc(32000 * 3))).toBe(false);
    expect(hasSpeech(tone(3, 60))).toBe(false);
    expect(hasSpeech(tone(2, 3000))).toBe(true);
  });

  it('is false for a very short click', () => {
    expect(
      hasSpeech(Buffer.concat([Buffer.alloc(64000), tone(0.08, 3000), Buffer.alloc(64000)])),
    ).toBe(false);
  });
});
