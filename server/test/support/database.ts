import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Tests that need Postgres run only when TEST_DATABASE_URL points to an empty test database */
export const testDatabaseUrl = process.env.TEST_DATABASE_URL;
export const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

export interface TestApp {
  app: INestApplication;
  url: string;
  audioDir: string;
  close: () => Promise<void>;
}

/** The whole backend, on a random port, with its own audio folder and a clean database */
export interface StartOptions {
  /** Stands in for the chat model */
  chatFetch?: unknown;
  /** Stands in for the speech-to-text service */
  groqFetch?: unknown;
  logger?: import('@nestjs/common').LoggerService;
  /** Empty the tables first (default). A second app in the same test must not do this. */
  clean?: boolean;
}

export async function startApp(
  env: Record<string, string> = {},
  options: StartOptions = {},
): Promise<TestApp> {
  const audioDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meeting-notes-audio-'));
  Object.assign(process.env, {
    GROQ_API_KEY: 'test-key',
    DATABASE_URL: testDatabaseUrl,
    JWT_SECRET: 'j'.repeat(40),
    AUDIO_DIR: audioDir,
    WORKER_POLL_MS: '0', // tests start the worker themselves
    CHAT_RETRY_DELAY_MS: '0',
    RETRY_DELAY_MS: '0',
    RETRANSCRIBE_RETRY_SECONDS: '0',
    ...env,
  });
  const { AppModule } = await import('../../src/app.module.js');
  const { CHAT_FETCH } = await import('../../src/providers/groq/index.js');
  const { HTTP_FETCH } = await import('../../src/features/transcription/http-fetch.js');
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.chatFetch) builder = builder.overrideProvider(CHAT_FETCH).useValue(options.chatFetch);
  if (options.groqFetch) builder = builder.overrideProvider(HTTP_FETCH).useValue(options.groqFetch);
  if (options.logger) builder = builder.setLogger(options.logger);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication();
  app.useWebSocketAdapter(new WsAdapter(app));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address();

  const { DataSource } = await import('typeorm');
  if (options.clean !== false) await app.get(DataSource).query('TRUNCATE users CASCADE');

  return {
    app,
    url: `http://127.0.0.1:${port}`,
    audioDir,
    close: async () => {
      await app.close();
      fs.rmSync(audioDir, { recursive: true, force: true });
    },
  };
}

/** A valid 16 kHz mono 16-bit WAV file of the given length */
export function wavFile(seconds: number): Buffer {
  const data = Buffer.alloc(seconds * 32000, 1);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** 16 kHz mono 16-bit WAV made of 30-second windows: loud (speech) or silent */
export function windowsWav(loud: boolean[]): Buffer {
  const parts = loud.map((isLoud) => {
    const pcm = Buffer.alloc(30 * 32000);
    if (isLoud)
      for (let i = 0; i < pcm.length / 2; i++)
        pcm.writeInt16LE(Math.round(5000 * Math.sin((2 * Math.PI * 440 * i) / 16000)), i * 2);
    return pcm;
  });
  const data = Buffer.concat(parts);
  const wav = wavFile(0);
  wav.writeUInt32LE(36 + data.length, 4);
  wav.writeUInt32LE(data.length, 40);
  return Buffer.concat([wav, data]);
}

export interface Account {
  email: string;
  accessToken: string;
  refreshToken: string;
}

export const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export async function signup(
  url: string,
  email: string,
  password = 'password-123',
): Promise<Account> {
  const res = await fetch(`${url}/auth/signup`, json({ email, password }));
  const body = (await res.json()) as Account;
  return { ...body, email };
}

export const bearer = (account: Pick<Account, 'accessToken'>) => ({
  authorization: `Bearer ${account.accessToken}`,
});

/** Uploads a meeting like the desktop app does */
export function upload(
  url: string,
  account: Account,
  data: object,
  audio: Buffer | string = wavFile(3),
) {
  const form = new FormData();
  form.append(
    'audio',
    new Blob([typeof audio === 'string' ? audio : new Uint8Array(audio)]),
    'meeting.wav',
  );
  form.append('data', JSON.stringify(data));
  return fetch(`${url}/meetings`, { method: 'POST', headers: bearer(account), body: form });
}

export const sampleMeeting = (overrides: object = {}) => ({
  title: 'Weekly sync',
  notes: 'Remember the budget',
  bookmarks: [5, 12],
  transcript: [
    { sequence: 0, track: 'mic', startSeconds: 0, text: 'hello from me' },
    {
      sequence: 0,
      track: 'system',
      startSeconds: 0,
      text: 'welcome everyone to the roadmap review',
    },
    { sequence: 1, track: 'system', startSeconds: 30, text: '', error: 'Too many requests' },
  ],
  ...overrides,
});

export const signupFor = signup;
