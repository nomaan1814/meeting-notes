import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env';
import { ChatError } from './chat-errors';

export const CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const CHAT_FETCH = Symbol('CHAT_FETCH');
export type ChatFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompleteOptions {
  /** Ask for a JSON object as the answer */
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
}

const MAX_WAIT_SECONDS = 60;

/** Talks to Groq's chat models. Nothing it receives or sends is logged. */
@Injectable()
export class GroqChatClient {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    @Inject(CHAT_FETCH) private readonly fetchFn: ChatFetch,
  ) {}

  /** Returns the model's answer. Tries once more after a limit, a network error or a 5xx. */
  async complete(messages: ChatMessage[], options: CompleteOptions = {}): Promise<string> {
    try {
      return await this.attempt(messages, options);
    } catch (err) {
      if (!(err instanceof ChatError) || !err.retryable) throw err;
      const wait = err.retryAfterSeconds
        ? Math.min(err.retryAfterSeconds, MAX_WAIT_SECONDS) * 1000
        : this.config.get('CHAT_RETRY_DELAY_MS', { infer: true });
      await sleep(wait);
      return this.attempt(messages, options);
    }
  }

  private async attempt(messages: ChatMessage[], options: CompleteOptions): Promise<string> {
    let response: Response;
    try {
      response = await this.fetchFn(CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.get('GROQ_API_KEY', { infer: true })}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: this.config.get('GROQ_CHAT_MODEL', { infer: true }),
          messages,
          temperature: options.temperature ?? 0.2,
          ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
          ...(options.json ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(this.config.get('CHAT_TIMEOUT_MS', { infer: true })),
      });
    } catch (err) {
      if ((err as { name?: unknown } | null)?.name === 'TimeoutError')
        throw new ChatError('timeout');
      throw new ChatError('provider_failed', true);
    }

    if (response.status === 429) {
      const wait = Number(response.headers.get('retry-after'));
      throw new ChatError(
        'rate_limited',
        true,
        Number.isFinite(wait) && wait > 0 ? wait : undefined,
      );
    }
    if (response.status >= 500) throw new ChatError('provider_failed', true);
    if (!response.ok) throw new ChatError('provider_failed');

    try {
      const body = (await response.json()) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      };
      const content = body.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content.trim()) return content;
    } catch {
      // fall through
    }
    throw new ChatError('provider_failed');
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
