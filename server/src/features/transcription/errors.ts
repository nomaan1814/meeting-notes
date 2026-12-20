export type ErrorCode =
  | 'invalid_chunk'
  | 'too_large'
  | 'invalid_message'
  | 'too_busy'
  | 'rate_limited'
  | 'provider_failed'
  | 'timeout';

/** What the app is told. Never includes text from the provider. */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  invalid_chunk: 'Audio chunk is not valid.',
  too_large: 'Audio chunk is too large.',
  invalid_message: 'Send audio as binary messages.',
  too_busy: 'Too many chunks at once.',
  rate_limited: 'Too many requests. Try again shortly.',
  provider_failed: 'Transcription service failed.',
  timeout: 'Transcription took too long.',
};

export class TranscriptionError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** True for failures worth trying once more (network errors and 5xx) */
    readonly retryable = false,
  ) {
    super(ERROR_MESSAGES[code]);
  }
}
