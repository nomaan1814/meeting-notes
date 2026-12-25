import { describe, expect, it, vi } from 'vitest';
import { ApiClient, AuthError, expiresSoon, type TokenStore } from '../src/main/api/client';

const user = { id: 'u1', email: 'ana@example.com' };

/** A fake JWT that runs out in `seconds` */
const jwt = (seconds: number, n = 0) =>
  `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds, n })).toString('base64url')}.s`;

const session = (n: number, seconds = 3600) => ({ accessToken: jwt(seconds, n), refreshToken: `refresh-${n}`, user });
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

function memoryStore(initial: string | null = null): TokenStore & { value: string | null } {
  const store = {
    value: initial,
    load: async () => store.value,
    save: async (token: string | null) => void (store.value = token),
  };
  return store;
}

function setup(handler: (path: string, init: RequestInit) => Response | Promise<Response>, saved: string | null = null) {
  const calls: Array<{ path: string; init: RequestInit }> = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const path = String(url).replace('http://backend', '');
    calls.push({ path, init });
    return handler(path, init);
  }) as unknown as typeof fetch;
  const store = memoryStore(saved);
  const client = new ApiClient('http://backend', store, fetchImpl);
  return { client, store, calls };
}

const authHeader = (init: RequestInit) => (init.headers as Record<string, string>).authorization;

describe('ApiClient', () => {
  it('login keeps the user and saves only the refresh token', async () => {
    const { client, store } = setup(() => reply(200, session(1)));
    expect(await client.login('ana@example.com', 'password-123')).toEqual(user);
    expect(client.user).toEqual(user);
    expect(store.value).toBe('refresh-1');
  });

  it('shows the server\'s message when login fails', async () => {
    const { client } = setup(() => reply(401, { message: 'Wrong email or password' }));
    await expect(client.login('a@b.c', 'password-123')).rejects.toThrow('Wrong email or password');
    expect(client.user).toBeNull();
  });

  it('says so when the backend cannot be reached', async () => {
    const client = new ApiClient('http://backend', memoryStore(), (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch);
    await expect(client.login('a@b.c', 'password-123')).rejects.toThrow(/Cannot reach the server/);
  });

  it('requests carry the access token', async () => {
    const { client, calls } = setup(() => reply(200, session(1)));
    await client.login('a@b.c', 'password-123');
    calls.length = 0;
    await client.request('/meetings');
    expect(authHeader(calls[0].init)).toMatch(/^Bearer h\./);
  });

  it('on 401 it renews the login once and repeats the request', async () => {
    let meetingsCalls = 0;
    const { client, store, calls } = setup((path) => {
      if (path === '/meetings') return ++meetingsCalls === 1 ? reply(401) : reply(200, []);
      return reply(200, path === '/auth/refresh' ? session(2) : session(1));
    });
    await client.login('a@b.c', 'password-123');
    const res = await client.request('/meetings');
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.path)).toEqual(['/auth/login', '/meetings', '/auth/refresh', '/meetings']);
    expect(store.value).toBe('refresh-2');
  });

  it('several requests that fail together share one renewal', async () => {
    const first = session(1);
    const { client, calls } = setup((path, init) => {
      if (path === '/auth/login') return reply(200, first);
      if (path === '/auth/refresh') return reply(200, session(2));
      return authHeader(init) === `Bearer ${first.accessToken}` ? reply(401) : reply(200, []); // the old token is refused
    });
    await client.login('a@b.c', 'password-123');
    await Promise.all([client.request('/meetings'), client.request('/meetings/trash'), client.request('/meetings?search=x')]);
    expect(calls.filter((c) => c.path === '/auth/refresh')).toHaveLength(1);
  });

  it('when the refresh token is refused, signs out, tells the window, and throws AuthError', async () => {
    const { client, store } = setup((path) => (path === '/auth/login' ? reply(200, session(1)) : reply(401)));
    const onSignedOut = vi.fn();
    client.onSignedOut = onSignedOut;
    await client.login('a@b.c', 'password-123');
    await expect(client.request('/meetings')).rejects.toBeInstanceOf(AuthError);
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(client.user).toBeNull();
    expect(store.value).toBeNull();
  });

  it('turns server errors into messages', async () => {
    const { client } = setup((path) => (path === '/auth/login' ? reply(200, session(1)) : reply(404, { message: 'Not Found' })));
    await client.login('a@b.c', 'password-123');
    await expect(client.request('/meetings/x')).rejects.toThrow('Not Found');
  });

  it('restore signs in again with the saved refresh token', async () => {
    const { client, store, calls } = setup(() => reply(200, session(2)), 'refresh-1');
    expect(await client.restore()).toEqual(user);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ refreshToken: 'refresh-1' });
    expect(store.value).toBe('refresh-2');
  });

  it('restore returns null with nothing saved, or when the saved login is refused', async () => {
    expect(await setup(() => reply(200, session(1))).client.restore()).toBeNull();
    const refused = setup(() => reply(401), 'old');
    expect(await refused.client.restore()).toBeNull();
    expect(refused.store.value).toBeNull();
  });

  it('restore keeps the saved login when the backend is down', async () => {
    const store = memoryStore('refresh-1');
    const client = new ApiClient('http://backend', store, (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch);
    await expect(client.restore()).rejects.toThrow(/Cannot reach the server/);
    expect(store.value).toBe('refresh-1');
  });

  it('logout forgets everything and tells the backend', async () => {
    const { client, store, calls } = setup((path) => (path === '/auth/logout' ? reply(204) : reply(200, session(1))));
    await client.login('a@b.c', 'password-123');
    await client.logout();
    expect(client.user).toBeNull();
    expect(store.value).toBeNull();
    expect(calls.at(-1)?.path).toBe('/auth/logout');
    expect(JSON.parse(calls.at(-1)?.init.body as string)).toEqual({ refreshToken: 'refresh-1' });
  });

  it('freshAccessToken renews a token that is about to run out', async () => {
    const { client, calls } = setup((path) => reply(200, path === '/auth/login' ? session(1, 20) : session(2)));
    await client.login('a@b.c', 'password-123');
    const token = await client.freshAccessToken();
    expect(calls.map((c) => c.path)).toEqual(['/auth/login', '/auth/refresh']);
    expect(expiresSoon(token)).toBe(false);
  });

  it('freshAccessToken throws AuthError when nobody is signed in', async () => {
    await expect(setup(() => reply(200)).client.freshAccessToken()).rejects.toBeInstanceOf(AuthError);
  });
});

describe('expiresSoon', () => {
  it('compares the expiry with now, and treats garbage as expired', () => {
    expect(expiresSoon(jwt(3600))).toBe(false);
    expect(expiresSoon(jwt(30))).toBe(true);
    expect(expiresSoon('garbage')).toBe(true);
  });
});
