import { Injectable } from '@nestjs/common';
import { GroqClient } from './groq.client';
import { toWav } from './wav';

/** Transcribes audio that is already saved (16 kHz, mono, 16-bit), for other features */
@Injectable()
export class FileTranscriber {
  constructor(private readonly groq: GroqClient) {}

  /** The text of the audio. Throws a TranscriptionError when the provider fails. */
  transcribe(pcm: Buffer): Promise<string> {
    return this.groq.transcribe(toWav(pcm));
  }
}
