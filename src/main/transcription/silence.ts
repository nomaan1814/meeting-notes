import { SAMPLE_RATE } from '../../shared/audio';

// Tune these on real recordings. A frame counts as "loud" when its volume is
// above LOUD_RMS (about -39 dB of the maximum). Room noise is usually well below.
const FRAME_SAMPLES = SAMPLE_RATE / 50; // 20 ms
const LOUD_RMS = 350;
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
    if (Math.sqrt(sumOfSquares / FRAME_SAMPLES) >= LOUD_RMS && ++loudFrames >= MIN_LOUD_FRAMES) {
      return true;
    }
  }
  return false;
}

function envelope(pcm: Buffer, frames: number): number[] {
  const result: number[] = [];
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * FRAME_SAMPLES; i < (f + 1) * FRAME_SAMPLES; i++) {
      const s = pcm.readInt16LE(i * 2);
      sum += s * s;
    }
    result.push(Math.sqrt(sum / FRAME_SAMPLES));
  }
  return result;
}

function correlation(a: number[], b: number[], lag: number): number {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < a.length; i++) {
    const j = i + lag;
    if (j >= 0 && j < b.length) {
      xs.push(a[i]);
      ys.push(b[j]);
    }
  }
  const n = xs.length;
  if (n < 50) return 0;
  const mx = xs.reduce((p, c) => p + c, 0) / n;
  const my = ys.reduce((p, c) => p + c, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  // A steady sound (no rise and fall) tells nothing about whether it is an echo
  const MIN_VARIANCE = 50 * 50;
  return sxx / n > MIN_VARIANCE && syy / n > MIN_VARIANCE ? sxy / Math.sqrt(sxx * syy) : 0;
}

const ECHO_CORRELATION = 0.7;
const MAX_LAG_FRAMES = 15; // 0.3 s

/**
 * Whether the microphone only hears the meeting audio coming out of the speakers.
 * Both tracks then rise and fall together; two different people do not.
 */
export function isEcho(mic: Buffer, system: Buffer): boolean {
  const frames = Math.floor(Math.min(mic.length, system.length) / 2 / FRAME_SAMPLES);
  const a = envelope(mic, frames);
  const b = envelope(system, frames);
  for (let lag = -MAX_LAG_FRAMES; lag <= MAX_LAG_FRAMES; lag++) {
    if (correlation(a, b, lag) >= ECHO_CORRELATION) return true;
  }
  return false;
}
