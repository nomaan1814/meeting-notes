// The same "is anyone speaking?" check as the desktop app (D-012), for saved audio.
const SAMPLE_RATE = 16000;
const FRAME_SAMPLES = SAMPLE_RATE / 50; // 20 ms
const LOUD_RMS = 350; // about -39 dB of the maximum
const MIN_LOUD_FRAMES = 10; // 0.2 s of sound in total

/** Whether anyone seems to be speaking in this audio (16-bit mono PCM) */
export function hasSpeech(pcm: Buffer): boolean {
  const samples = Math.floor(pcm.length / 2);
  let loudFrames = 0;
  for (let start = 0; start + FRAME_SAMPLES <= samples; start += FRAME_SAMPLES) {
    let sumOfSquares = 0;
    for (let i = start; i < start + FRAME_SAMPLES; i++) {
      const sample = pcm.readInt16LE(i * 2);
      sumOfSquares += sample * sample;
    }
    if (Math.sqrt(sumOfSquares / FRAME_SAMPLES) >= LOUD_RMS && ++loudFrames >= MIN_LOUD_FRAMES)
      return true;
  }
  return false;
}
