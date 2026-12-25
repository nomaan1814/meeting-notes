import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { WebSocket } from 'ws';
import { audio, frame, okResponse } from './support/transcription';

type Reply = Record<string, unknown>;

/** Opens a connection and collects every reply */
async function connect(url: string) {
  const socket = new WebSocket(url);
  const replies: Reply[] = [];
  socket.on('message', (data) => replies.push(JSON.parse((data as Buffer).toString())));
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  const waitFor = async (count: number) => {
    for (let i = 0; i < 100 && replies.length < count; i++)
      await new Promise((r) => setTimeout(r, 20));
    return replies;
  };
  return { socket, replies, waitFor };
}

describe('Transcription over WebSocket', () => {
  let app: INestApplication;
  let url: string;
  const fetchMock = jest.fn();
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);

  beforeAll(async () => {
    process.env.GROQ_API_KEY = 'test-key';
    process.env.RETRY_DELAY_MS = '10';
    process.env.DATABASE_URL = 'postgres://unused:unused@localhost:5432/unused';
    process.env.JWT_SECRET = 'x'.repeat(32);
    // Loaded after the environment is set, because the config is checked on import
    const { appConfig } = await import('../src/config/app-config.js');
    const { TranscriptionModule } = await import('../src/features/transcription/index.js');
    const { TokensService } = await import('../src/features/auth/index.js');
    const { HTTP_FETCH } = await import('../src/features/transcription/http-fetch.js');

    const moduleRef = await Test.createTestingModule({
      imports: [appConfig(), TranscriptionModule],
    })
      .overrideProvider(HTTP_FETCH)
      .useValue(fetchMock)
      .compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address();
    const token = app.get(TokensService).signAccess('a-user');
    url = `ws://127.0.0.1:${port}/transcription?token=${token}`;
    process.on('unhandledRejection', onUnhandled);
  });

  afterAll(async () => {
    process.off('unhandledRejection', onUnhandled);
    await app.close();
  });

  beforeEach(() => fetchMock.mockReset());

  it('AC-1, AC-2: a mic chunk and a system chunk with the same sequence get two replies', async () => {
    fetchMock.mockImplementation(async () => okResponse('some words'));
    const { socket, waitFor } = await connect(url);
    socket.send(frame(0, 11, audio(8)));
    socket.send(frame(1, 11, audio(8)));

    const replies = await waitFor(2);
    expect(replies).toHaveLength(2);
    const tracks = replies.map((r) => String(r.track)).sort((a, b) => a.localeCompare(b));
    expect(tracks).toEqual(['mic', 'system']);
    replies.forEach((r) =>
      expect(r).toMatchObject({ type: 'transcript', sequence: 11, text: 'some words' }),
    );
    socket.close();
  });

  it('AC-6: a text message gets invalid_message', async () => {
    const { socket, waitFor } = await connect(url);
    socket.send('hello');
    const [reply] = await waitFor(1);
    expect(reply).toMatchObject({
      type: 'error',
      code: 'invalid_message',
      sequence: null,
      track: null,
    });
    socket.close();
  });

  it('AC-11: the connection stays open after an error and the next chunk is transcribed', async () => {
    fetchMock.mockImplementation(async () => okResponse('after the error'));
    const { socket, waitFor } = await connect(url);
    socket.send(frame(0, 1, audio(3))); // odd length: invalid
    socket.send(frame(0, 2, audio(4)));
    const replies = await waitFor(2);
    expect(replies.find((r) => r.sequence === 1)).toMatchObject({
      type: 'error',
      code: 'invalid_chunk',
    });
    expect(replies.find((r) => r.sequence === 2)).toMatchObject({
      type: 'transcript',
      text: 'after the error',
    });
    socket.close();
  });

  it('AC-14: if the app disconnects while a chunk waits, the backend keeps working', async () => {
    fetchMock.mockImplementation(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(okResponse('late')), 100)),
    );
    const first = await connect(url);
    first.socket.send(frame(0, 1, audio(4)));
    await new Promise((r) => setTimeout(r, 20));
    first.socket.close();
    await new Promise((r) => setTimeout(r, 250)); // the late answer arrives for nobody

    fetchMock.mockImplementation(async () => okResponse('still alive'));
    const second = await connect(url);
    second.socket.send(frame(1, 1, audio(4)));
    const [reply] = await second.waitFor(1);
    expect(reply).toMatchObject({ type: 'transcript', text: 'still alive' });
    expect(unhandled).toEqual([]);
    second.socket.close();
  });
});
