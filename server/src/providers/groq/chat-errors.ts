export type ChatErrorCode = 'rate_limited' | 'provider_failed' | 'timeout';

/** A failed request to the chat model. The message never contains text from the provider. */
export class ChatError extends Error {
  constructor(
    readonly code: ChatErrorCode,
    /** True for failures worth one more try (limits, network errors and 5xx) */
    readonly retryable = false,
    /** Seconds the provider asked us to wait, if it said */
    readonly retryAfterSeconds?: number,
  ) {
    super(
      code === 'rate_limited'
        ? 'The AI service is busy. Try again in a moment.'
        : code === 'timeout'
          ? 'The AI service took too long.'
          : 'The AI service failed.',
    );
  }
}
