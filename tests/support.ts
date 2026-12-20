/** 16-bit mono PCM at 16 kHz: a loud steady tone (counts as speech) */
export function tone(seconds: number, amplitude = 3000): Buffer {
  const samples = Math.round(seconds * 16000);
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    pcm.writeInt16LE(Math.round(amplitude * Math.sin((2 * Math.PI * 440 * i) / 16000)), i * 2);
  }
  return pcm;
}

/** Digital silence */
export const silence = (seconds: number): Buffer => Buffer.alloc(Math.round(seconds * 16000) * 2);
