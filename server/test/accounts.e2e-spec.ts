import { WebSocket } from 'ws';
import {
  bearer,
  describeWithDatabase,
  json,
  signup,
  startApp,
  type TestApp,
} from './support/database';

describeWithDatabase('Accounts', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(() => t.close());

  it('AC-1: signup creates an account; the same email in other letters is refused with 409', async () => {
    const first = await fetch(
      `${t.url}/auth/signup`,
      json({ email: 'Ana@Example.com', password: 'password-123' }),
    );
    expect(first.status).toBe(201);
    const body = (await first.json()) as { user: { email: string }; accessToken: string };
    expect(body.user.email).toBe('ana@example.com');
    expect(body.accessToken).toBeTruthy();

    const again = await fetch(
      `${t.url}/auth/signup`,
      json({ email: 'ANA@example.com', password: 'password-123' }),
    );
    expect(again.status).toBe(409);
  });

  it('AC-2: a password shorter than 8 characters is refused, and passwords are stored hashed', async () => {
    const short = await fetch(
      `${t.url}/auth/signup`,
      json({ email: 'b@example.com', password: 'short' }),
    );
    expect(short.status).toBe(400);

    await signup(t.url, 'hash@example.com', 'my-secret-pass');
    const { DataSource } = await import('typeorm');
    const rows = await t.app
      .get(DataSource)
      .query(`SELECT "passwordHash" FROM users WHERE email = 'hash@example.com'`);
    expect(rows[0].passwordHash).not.toContain('my-secret-pass');
    expect(rows[0].passwordHash).toMatch(/^[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
  });

  it('AC-3: a wrong email and a wrong password get the same 401 answer', async () => {
    await signup(t.url, 'login@example.com', 'right-password');
    const wrongPassword = await fetch(
      `${t.url}/auth/login`,
      json({ email: 'login@example.com', password: 'wrong-password' }),
    );
    const wrongEmail = await fetch(
      `${t.url}/auth/login`,
      json({ email: 'nobody@example.com', password: 'right-password' }),
    );
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await wrongEmail.json());

    const ok = await fetch(
      `${t.url}/auth/login`,
      json({ email: 'LOGIN@example.com', password: 'right-password' }),
    );
    expect(ok.status).toBe(200);
  });

  it('AC-4: a refresh token works once and gives a new pair', async () => {
    const account = await signup(t.url, 'refresh@example.com');
    const first = await fetch(
      `${t.url}/auth/refresh`,
      json({ refreshToken: account.refreshToken }),
    );
    expect(first.status).toBe(200);
    const next = (await first.json()) as { accessToken: string; refreshToken: string };
    expect(next.refreshToken).not.toBe(account.refreshToken);

    const me = await fetch(`${t.url}/meetings`, { headers: bearer(next) });
    expect(me.status).toBe(200);
  });

  it('AC-4: an expired refresh token is refused', async () => {
    const account = await signup(t.url, 'expired@example.com');
    const { DataSource } = await import('typeorm');
    await t.app
      .get(DataSource)
      .query(`UPDATE refresh_tokens SET "expiresAt" = now() - interval '1 day'`);
    const res = await fetch(`${t.url}/auth/refresh`, json({ refreshToken: account.refreshToken }));
    expect(res.status).toBe(401);
  });

  it('AC-5: reusing a refresh token ends all sessions of that user', async () => {
    const account = await signup(t.url, 'reuse@example.com');
    const first = await fetch(
      `${t.url}/auth/refresh`,
      json({ refreshToken: account.refreshToken }),
    );
    const next = (await first.json()) as { refreshToken: string };

    const reuse = await fetch(
      `${t.url}/auth/refresh`,
      json({ refreshToken: account.refreshToken }),
    );
    expect(reuse.status).toBe(401);
    const stolen = await fetch(`${t.url}/auth/refresh`, json({ refreshToken: next.refreshToken }));
    expect(stolen.status).toBe(401);
  });

  it('logout makes the refresh token useless', async () => {
    const account = await signup(t.url, 'logout@example.com');
    const out = await fetch(`${t.url}/auth/logout`, json({ refreshToken: account.refreshToken }));
    expect(out.status).toBe(204);
    const res = await fetch(`${t.url}/auth/refresh`, json({ refreshToken: account.refreshToken }));
    expect(res.status).toBe(401);
  });

  it('AC-6: meetings routes need a valid access token', async () => {
    expect((await fetch(`${t.url}/meetings`)).status).toBe(401);
    expect(
      (await fetch(`${t.url}/meetings`, { headers: { authorization: 'Bearer nonsense' } })).status,
    ).toBe(401);
    expect((await fetch(`${t.url}/meetings/trash`)).status).toBe(401);
  });

  it('AC-6: the WebSocket is closed with 4401 without a valid token', async () => {
    const wsUrl = t.url.replace('http', 'ws');
    for (const query of ['', '?token=garbage']) {
      const code = await new Promise<number>((resolve, reject) => {
        const socket = new WebSocket(`${wsUrl}/transcription${query}`);
        socket.once('close', resolve);
        socket.once('error', reject);
      });
      expect(code).toBe(4401);
    }
  });

  it('AC-6: the WebSocket stays open with a valid token', async () => {
    const account = await signup(t.url, 'socket@example.com');
    const wsUrl = t.url.replace('http', 'ws');
    const socket = new WebSocket(`${wsUrl}/transcription?token=${account.accessToken}`);
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    await new Promise((r) => setTimeout(r, 150));
    expect(socket.readyState).toBe(WebSocket.OPEN);
    socket.close();
  });
});
