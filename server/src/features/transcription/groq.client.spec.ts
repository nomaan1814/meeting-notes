import {
  configFrom,
  failedResponse,
  okResponse,
  testConfig,
  audio,
} from '../../../test/support/transcription';
import { GROQ_URL, GroqClient } from './groq.client';
import { TranscriptionError } from './errors';
import { toWav } from './wav';

function clientWith(fetchMock: jest.Mock, overrides: Record<string, string> = {}) {
  return new GroqClient(configFrom(testConfig(overrides)) as never, fetchMock as never);
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (err) {
    return err instanceof TranscriptionError ? err.code : 'other error';
  }
  return 'no error';
};

describe('GroqClient', () => {
  const wav = toWav(audio(8));

  it('AC-3: sends multipart with the model, no language, the WAV and the key', async () => {
    const fetchMock = jest.fn().mockResolvedValue(okResponse('hello'));
    await expect(clientWith(fetchMock).transcribe(wav)).resolves.toBe('hello');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(GROQ_URL);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer test-key' });
    const form = init.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('model')).toBe('whisper-large-v3');
    expect(form.has('language')).toBe(false);
    const file = form.get('file') as Blob;
    expect(Buffer.from(await file.arrayBuffer())).toEqual(wav);
  });

  it('AC-7: 429 gives rate_limited and is not retried', async () => {
    const fetchMock = jest.fn().mockResolvedValue(failedResponse(429));
    expect(await codeOf(clientWith(fetchMock).transcribe(wav))).toBe('rate_limited');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([400, 401, 413])('AC-7: %i gives provider_failed and is not retried', async (status) => {
    const fetchMock = jest.fn().mockResolvedValue(failedResponse(status));
    expect(await codeOf(clientWith(fetchMock).transcribe(wav))).toBe('provider_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('AC-7: the error never contains the provider text', async () => {
    const fetchMock = jest.fn().mockResolvedValue(failedResponse(400));
    await expect(clientWith(fetchMock).transcribe(wav)).rejects.toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('SECRET') }),
    );
  });

  it('AC-8: retries once after a 5xx, waiting RETRY_DELAY_MS, and returns the second answer', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(failedResponse(503))
      .mockResolvedValueOnce(okResponse('second try'));
    const started = Date.now();
    await expect(clientWith(fetchMock).transcribe(wav)).resolves.toBe('second try');
    expect(Date.now() - started).toBeGreaterThanOrEqual(25);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('AC-8: retries once after a network error', async () => {
    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(okResponse('ok'));
    await expect(clientWith(fetchMock).transcribe(wav)).resolves.toBe('ok');
  });

  it('AC-8: gives provider_failed when the retry fails too, after exactly two requests', async () => {
    const fetchMock = jest.fn().mockResolvedValue(failedResponse(500));
    expect(await codeOf(clientWith(fetchMock).transcribe(wav))).toBe('provider_failed');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('AC-9: gives timeout when the provider is too slow, without retrying', async () => {
    const fetchMock = jest.fn(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    expect(
      await codeOf(
        clientWith(fetchMock as never, { TRANSCRIPTION_TIMEOUT_MS: '20' }).transcribe(wav),
      ),
    ).toBe('timeout');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives provider_failed when the answer has no text', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response('{"nope":1}', { status: 200 }));
    expect(await codeOf(clientWith(fetchMock).transcribe(wav))).toBe('provider_failed');
  });
});
