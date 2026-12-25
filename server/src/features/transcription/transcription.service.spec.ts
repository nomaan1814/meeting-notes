import fs from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  FakeLogger,
  audio,
  configFrom,
  failedResponse,
  frame,
  okResponse,
  testConfig,
} from '../../../test/support/transcription';
import { GroqClient } from './groq.client';
import { HTTP_FETCH } from './http-fetch';
import { Session } from './session';
import { TranscriptionService } from './transcription.service';

async function setup(fetchMock: jest.Mock, overrides: Record<string, string> = {}) {
  const logger = new FakeLogger();
  const moduleRef = await Test.createTestingModule({
    providers: [
      TranscriptionService,
      GroqClient,
      { provide: HTTP_FETCH, useValue: fetchMock },
      { provide: ConfigService, useValue: configFrom(testConfig(overrides)) },
    ],
  })
    .setLogger(logger)
    .compile();
  return { service: moduleRef.get(TranscriptionService), session: new Session(), logger };
}

/** A fetch whose answers are released by the test */
function heldFetch() {
  const releases: Array<() => void> = [];
  const fetchMock = jest.fn(
    () => new Promise<Response>((resolve) => releases.push(() => resolve(okResponse('done')))),
  );
  return { fetchMock, release: () => releases.splice(0).forEach((r) => r()) };
}

describe('TranscriptionService', () => {
  it('AC-1: returns the text for a valid chunk', async () => {
    const { service, session } = await setup(
      jest.fn().mockResolvedValue(okResponse('hello there')),
    );
    const reply = await service.handle(session, frame(0, 7, audio(4)), true);
    expect(reply).toEqual({ type: 'transcript', sequence: 7, track: 'mic', text: 'hello there' });
  });

  it('AC-2: each track gets its own reply with its own track and the shared sequence', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(okResponse('from mic'))
      .mockResolvedValueOnce(okResponse('from system'));
    const { service, session } = await setup(fetchMock);
    const mic = await service.handle(session, frame(0, 3, audio(4)), true);
    const system = await service.handle(session, frame(1, 3, audio(4)), true);
    expect(mic).toMatchObject({ sequence: 3, track: 'mic', text: 'from mic' });
    expect(system).toMatchObject({ sequence: 3, track: 'system', text: 'from system' });
  });

  it('AC-4: an invalid chunk gets invalid_chunk and never reaches the provider', async () => {
    const fetchMock = jest.fn();
    const { service, session } = await setup(fetchMock);
    const reply = await service.handle(session, frame(0, 4, audio(3)), true);
    expect(reply).toMatchObject({
      type: 'error',
      code: 'invalid_chunk',
      sequence: 4,
      track: 'mic',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AC-5: a chunk over the limit gets too_large and never reaches the provider', async () => {
    const fetchMock = jest.fn();
    const { service, session } = await setup(fetchMock, { MAX_CHUNK_BYTES: '10' });
    const reply = await service.handle(session, frame(1, 4, audio(12)), true);
    expect(reply).toMatchObject({ type: 'error', code: 'too_large', sequence: 4, track: 'system' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AC-6: a text message gets invalid_message', async () => {
    const { service, session } = await setup(jest.fn());
    const reply = await service.handle(session, Buffer.from('hello'), false);
    expect(reply).toMatchObject({
      type: 'error',
      code: 'invalid_message',
      sequence: null,
      track: null,
    });
  });

  it('AC-7: a rate limit from the provider becomes rate_limited, with a safe message', async () => {
    const { service, session } = await setup(jest.fn().mockResolvedValue(failedResponse(429)));
    const reply = await service.handle(session, frame(0, 1, audio(4)), true);
    expect(reply).toMatchObject({ type: 'error', code: 'rate_limited', sequence: 1, track: 'mic' });
    expect(JSON.stringify(reply)).not.toContain('SECRET');
  });

  it('AC-10: with the maximum already waiting, an extra chunk gets too_busy and the others finish', async () => {
    const { fetchMock, release } = heldFetch();
    const { service, session } = await setup(fetchMock, { MAX_IN_FLIGHT: '2' });

    const first = service.handle(session, frame(0, 1, audio(4)), true);
    const second = service.handle(session, frame(1, 1, audio(4)), true);
    const third = await service.handle(session, frame(0, 2, audio(4)), true);
    expect(third).toMatchObject({ type: 'error', code: 'too_busy', sequence: 2, track: 'mic' });

    release();
    expect(await first).toMatchObject({ type: 'transcript', sequence: 1, track: 'mic' });
    expect(await second).toMatchObject({ type: 'transcript', sequence: 1, track: 'system' });

    // the room is free again
    const again = service.handle(session, frame(0, 3, audio(4)), true);
    release();
    expect(await again).toMatchObject({ type: 'transcript', sequence: 3 });
  });

  it('AC-11: after an error, the same session transcribes the next chunk', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(failedResponse(400))
      .mockResolvedValueOnce(okResponse('fine'));
    const { service, session } = await setup(fetchMock);
    const bad = await service.handle(session, frame(0, 1, audio(4)), true);
    const good = await service.handle(session, frame(0, 2, audio(4)), true);
    expect(bad).toMatchObject({ type: 'error', code: 'provider_failed' });
    expect(good).toMatchObject({ type: 'transcript', text: 'fine' });
  });

  it('AC-12: logs contain no audio and no transcript text, only ids and sizes', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(okResponse('SECRET TRANSCRIPT'))
      .mockResolvedValueOnce(failedResponse(400));
    const { service, session, logger } = await setup(fetchMock);
    await service.handle(session, frame(0, 1, audio(4)), true);
    await service.handle(session, frame(1, 1, audio(4)), true);

    expect(logger.lines.length).toBeGreaterThan(0);
    const logged = logger.lines.join('\n');
    expect(logged).not.toContain('SECRET');
    expect(logged).not.toContain('test-key');
    expect(logged).toMatch(/seq=1/);
    expect(logged).toMatch(/track=mic/);
  });

  it('AC-15: processing a chunk writes no files', async () => {
    const { service, session } = await setup(jest.fn().mockResolvedValue(okResponse('text')));
    const spies = [
      jest.spyOn(fs, 'writeFile'),
      jest.spyOn(fs, 'writeFileSync'),
      jest.spyOn(fs, 'appendFile'),
      jest.spyOn(fs, 'appendFileSync'),
      jest.spyOn(fs, 'createWriteStream'),
      jest.spyOn(fs.promises, 'writeFile'),
      jest.spyOn(fs.promises, 'appendFile'),
    ];
    await service.handle(session, frame(0, 1, audio(4)), true);
    spies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    spies.forEach((spy) => spy.mockRestore());
  });
});
