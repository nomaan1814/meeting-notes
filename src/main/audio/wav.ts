import { BYTES_PER_SECOND, SAMPLE_RATE, WAV_HEADER_BYTES } from '../../shared/audio';

/** Adds the tracks together, sample by sample */
export function mix(tracks: Buffer[]): Buffer {
  const samples = Math.max(0, ...tracks.map((t) => Math.floor(t.length / 2)));
  const out = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    let sum = 0;
    for (const t of tracks) {
      if (i * 2 + 1 < t.length) sum += t.readInt16LE(i * 2);
    }
    out.writeInt16LE(Math.max(-32768, Math.min(32767, sum)), i * 2);
  }
  return out;
}

/** Raw audio has no header, so add the 44-byte WAV header */
export function toWav(pcm: Buffer): Buffer {
  const h = Buffer.alloc(WAV_HEADER_BYTES);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(SAMPLE_RATE, 24);
  h.writeUInt32LE(BYTES_PER_SECOND, 28);
  h.writeUInt16LE(2, 32); // bytes per sample
  h.writeUInt16LE(16, 34); // bits per sample
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
