import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env';
import { TranscriptionError } from './errors';
import { HTTP_FETCH, type HttpFetch } from './http-fetch';

export const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

/** The only code that knows how to talk to Groq */
@Injectable()
export class GroqClient {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    @Inject(HTTP_FETCH) private readonly fetchFn: HttpFetch,
  ) {}

  /** Sends a WAV file and returns the text. Retries once after a network error or a 5xx. */
  async transcribe(wav: Buffer): Promise<string> {
    try {
      return await this.attempt(wav);
    } catch (err) {
      if (!(err instanceof TranscriptionError) || !err.retryable) throw err;
      await sleep(this.config.get('RETRY_DELAY_MS', { infer: true }));
      return this.attempt(wav);
    }
  }

  private async attempt(wav: Buffer): Promise<string> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'audio.wav');
    form.append('model', this.config.get('GROQ_TRANSCRIPTION_MODEL', { infer: true }));

    let response: Response;
    try {
      response = await this.fetchFn(GROQ_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.get('GROQ_API_KEY', { infer: true })}` },
        body: form,
        signal: AbortSignal.timeout(this.config.get('TRANSCRIPTION_TIMEOUT_MS', { infer: true })),
      });
    } catch (err) {
      if (isTimeout(err)) throw new TranscriptionError('timeout');
      throw new TranscriptionError('provider_failed', true); // network error
    }

    if (response.status === 429) throw new TranscriptionError('rate_limited');
    if (response.status >= 500) throw new TranscriptionError('provider_failed', true);
    if (!response.ok) throw new TranscriptionError('provider_failed');

    try {
      const body: unknown = await response.json();
      const text = (body as { text?: unknown } | null)?.text;
      if (typeof text === 'string') return text;
    } catch (err) {
      if (isTimeout(err)) throw new TranscriptionError('timeout');
    }
    throw new TranscriptionError('provider_failed');
  }
}

const isTimeout = (err: unknown) => (err as { name?: unknown } | null)?.name === 'TimeoutError';
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
