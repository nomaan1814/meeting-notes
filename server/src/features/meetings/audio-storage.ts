import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { EnvironmentVariables } from '../../config/env';

const WAV_HEADER_BYTES = 44;

/** Checks that the first bytes are a 16 kHz, mono, 16-bit WAV file. Returns the audio length in bytes. */
export function readWavHeader(header: Buffer, fileBytes: number): number | null {
  if (header.length < WAV_HEADER_BYTES) return null;
  const ok =
    header.toString('ascii', 0, 4) === 'RIFF' &&
    header.toString('ascii', 8, 12) === 'WAVE' &&
    header.readUInt16LE(20) === 1 && // plain PCM
    header.readUInt16LE(22) === 1 && // mono
    header.readUInt32LE(24) === 16000 &&
    header.readUInt16LE(34) === 16;
  return ok ? fileBytes - WAV_HEADER_BYTES : null;
}

/** Where the audio files live */
@Injectable()
export class AudioStorage {
  readonly dir: string;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.dir = path.resolve(config.get('AUDIO_DIR', { infer: true }));
  }

  newFileName(): string {
    return `${randomUUID()}.wav`;
  }

  /** The full path of a stored file. Refuses names that point outside the folder. */
  pathOf(fileName: string): string {
    if (path.basename(fileName) !== fileName) throw new Error('Invalid file name');
    return path.join(this.dir, fileName);
  }

  async ensureDir(): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
  }

  /** Reads the header of a stored file, to check it */
  async inspect(fileName: string): Promise<number | null> {
    const file = await fs.open(this.pathOf(fileName), 'r');
    try {
      const { size } = await file.stat();
      const header = Buffer.alloc(WAV_HEADER_BYTES);
      await file.read(header, 0, WAV_HEADER_BYTES, 0);
      return readWavHeader(header, size);
    } finally {
      await file.close();
    }
  }

  async remove(fileName: string): Promise<void> {
    await fs.rm(this.pathOf(fileName), { force: true });
  }
}
