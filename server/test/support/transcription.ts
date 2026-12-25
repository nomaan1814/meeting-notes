import type { LoggerService } from '@nestjs/common';
import { validateEnv } from '../../src/config/env';

/** Audio bytes; the content does not matter to the backend */
export const audio = (bytes: number): Buffer => Buffer.alloc(bytes, 1);

/** One chunk as the desktop app sends it: track byte, 4-byte sequence, audio */
export function frame(track: number, sequence: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(5);
  header.writeUInt8(track, 0);
  header.writeUInt32BE(sequence, 1);
  return Buffer.concat([header, payload]);
}

export const okResponse = (text: string): Response =>
  new Response(JSON.stringify({ text }), { status: 200 });

export const failedResponse = (status: number): Response =>
  new Response('SECRET provider detail', { status });

/** A validated config with fast timings, for tests */
export function testConfig(overrides: Record<string, string> = {}) {
  return validateEnv({
    GROQ_API_KEY: 'test-key',
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
    JWT_SECRET: 'x'.repeat(32),
    RETRY_DELAY_MS: '30',
    TRANSCRIPTION_TIMEOUT_MS: '200',
    ...overrides,
  });
}

/** Stands in for ConfigService */
export const configFrom = (config: object) => ({
  get: (key: string) => (config as Record<string, unknown>)[key],
});

/** Collects everything the app logs, so tests can inspect it */
export class FakeLogger implements LoggerService {
  readonly lines: string[] = [];
  private add(message: unknown, extra: unknown[]) {
    this.lines.push([message, ...extra].map(String).join(' '));
  }
  log(message: unknown, ...extra: unknown[]) {
    this.add(message, extra);
  }
  warn(message: unknown, ...extra: unknown[]) {
    this.add(message, extra);
  }
  error(message: unknown, ...extra: unknown[]) {
    this.add(message, extra);
  }
  debug(message: unknown, ...extra: unknown[]) {
    this.add(message, extra);
  }
  verbose(message: unknown, ...extra: unknown[]) {
    this.add(message, extra);
  }
}
