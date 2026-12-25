import { ChatError } from './chat-errors';
import { GroqChatClient, type ChatFetch } from './groq-chat.client';

const config = {
  get: (key: string) =>
    ({
      GROQ_API_KEY: 'secret-key',
      GROQ_CHAT_MODEL: 'test-model',
      CHAT_TIMEOUT_MS: 1000,
      CHAT_RETRY_DELAY_MS: 0,
    })[key],
} as never;

const answer = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const messages = [{ role: 'user' as const, content: 'hi' }];

function client(...responses: Array<Response | Error>) {
  const fetchFn = jest.fn<ReturnType<ChatFetch>, Parameters<ChatFetch>>(async () => {
    const next = responses.shift() ?? new Response('', { status: 500 });
    if (next instanceof Error) throw next;
    return next;
  });
  return { chat: new GroqChatClient(config, fetchFn), fetchFn };
}

describe('GroqChatClient', () => {
  it('sends the model, the messages and the key, and returns the answer', async () => {
    const { chat, fetchFn } = client(answer('hello'));
    expect(await chat.complete(messages, { json: true })).toBe('hello');

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-key');
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: 'test-model',
      messages,
      response_format: { type: 'json_object' },
    });
  });

  it('AC-6: tries once more after a limit, a network error or a 5xx', async () => {
    for (const first of [
      new Response('', { status: 429 }),
      new Response('', { status: 503 }),
      new TypeError('fetch failed'),
    ]) {
      const { chat, fetchFn } = client(first, answer('ok'));
      expect(await chat.complete(messages)).toBe('ok');
      expect(fetchFn).toHaveBeenCalledTimes(2);
    }
  });

  it('AC-6: gives up after the second failure, with a message that has nothing from the provider', async () => {
    const { chat, fetchFn } = client(
      new Response('SECRET provider detail', { status: 429 }),
      new Response('SECRET provider detail', { status: 429 }),
    );
    const error = await chat.complete(messages).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ChatError);
    expect((error as ChatError).code).toBe('rate_limited');
    expect((error as ChatError).message).not.toContain('SECRET');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('does not retry a refusal such as a wrong key', async () => {
    const { chat, fetchFn } = client(new Response('', { status: 401 }));
    await expect(chat.complete(messages)).rejects.toMatchObject({ code: 'provider_failed' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('reports a timeout without retrying', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    const { chat, fetchFn } = client(timeout);
    await expect(chat.complete(messages)).rejects.toMatchObject({ code: 'timeout' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('treats an empty or odd answer as a failure', async () => {
    for (const body of [{}, { choices: [] }, { choices: [{ message: { content: '  ' } }] }]) {
      const { chat } = client(
        new Response(JSON.stringify(body)),
        new Response(JSON.stringify(body)),
      );
      await expect(chat.complete(messages)).rejects.toMatchObject({ code: 'provider_failed' });
    }
  });
});
