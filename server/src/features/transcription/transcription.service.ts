import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env';
import { ERROR_MESSAGES, TranscriptionError, type ErrorCode } from './errors';
import { parseFrame } from './frame';
import { GroqClient } from './groq.client';
import type { ServerMessage, Track } from './messages';
import type { Session } from './session';
import { toWav } from './wav';

@Injectable()
export class TranscriptionService {
  private readonly logger = new Logger(TranscriptionService.name);

  constructor(
    private readonly groq: GroqClient,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Handles one message from the app. Always returns the reply to send, and never throws. */
  async handle(session: Session, data: Buffer, isBinary: boolean): Promise<ServerMessage> {
    if (!isBinary) return this.error('invalid_message', null, null);

    const parsed = parseFrame(data, this.config.get('MAX_CHUNK_BYTES', { infer: true }));
    if (!parsed.ok) return this.error(parsed.code, parsed.sequence, parsed.track);

    const { sequence, track, audio } = parsed.frame;
    if (session.inFlight >= this.config.get('MAX_IN_FLIGHT', { infer: true })) {
      return this.error('too_busy', sequence, track);
    }

    // Only ids, sizes and times are logged. Never audio or text.
    const label = `session=${session.id} seq=${sequence} track=${track} bytes=${audio.length}`;
    const started = Date.now();
    session.inFlight++;
    try {
      const text = await this.groq.transcribe(toWav(audio));
      this.logger.log(`${label} ok ${Date.now() - started}ms`);
      return { type: 'transcript', sequence, track, text };
    } catch (err) {
      const code = err instanceof TranscriptionError ? err.code : 'provider_failed';
      this.logger.warn(`${label} failed code=${code} ${Date.now() - started}ms`);
      return this.error(code, sequence, track);
    } finally {
      session.inFlight--;
    }
  }

  private error(code: ErrorCode, sequence: number | null, track: Track | null): ServerMessage {
    return { type: 'error', sequence, track, code, message: ERROR_MESSAGES[code] };
  }
}
