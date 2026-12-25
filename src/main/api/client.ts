import type { User } from '../../shared/types';

/** Raised when nobody is signed in, or the saved login no longer works */
export class AuthError extends Error {
  constructor(message = 'Please sign in') {
    super(message);
    this.name = 'AuthError';
  }
}

/** Keeps the refresh token between launches. null means "nothing saved". */
export interface TokenStore {
  load(): Promise<string | null>;
  save(refreshToken: string | null): Promise<void>;
}

interface Session {
  accessToken: string;
  refreshToken: string;
  user: User;
}

/** Whether a JWT runs out within the next `seconds` */
export function expiresSoon(token: string, seconds = 60): boolean {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { exp?: number };
    return !payload.exp || payload.exp * 1000 - Date.now() < seconds * 1000;
  } catch {
    return true;
  }
}

/** Talks to the backend over HTTP, signs requests, and renews the login when it runs out */
export class ApiClient {
  user: User | null = null;
  /** Called when the login ended by itself */
  onSignedOut: () => void = () => {};
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private renewing: Promise<void> | null = null;

  constructor(
    private readonly baseUrl: string,
    private readonly store: TokenStore,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** Signs in again with the saved refresh token, if there is one */
  async restore(): Promise<User | null> {
    if (this.user) return this.user;
    this.refreshToken = await this.store.load();
    if (!this.refreshToken) return null;
    try {
      await this.renew();
    } catch (err) {
      if (err instanceof AuthError) return null;
      throw err; // the backend is not reachable: keep the saved login for next time
    }
    return this.user;
  }

  signup(email: string, password: string): Promise<User> {
    return this.startSession('/auth/signup', { email, password });
  }

  login(email: string, password: string): Promise<User> {
    return this.startSession('/auth/login', { email, password });
  }

  async logout(): Promise<void> {
    const token = this.refreshToken;
    await this.forget();
    if (token) {
      await this.send('/auth/logout', jsonBody({ refreshToken: token })).catch(() => undefined);
    }
  }

  /** A token that is good for at least a minute. For the live connection. */
  async freshAccessToken(): Promise<string> {
    if (!this.accessToken && !(await this.restore())) throw new AuthError();
    if (this.accessToken && expiresSoon(this.accessToken)) await this.renew();
    if (!this.accessToken) throw new AuthError();
    return this.accessToken;
  }

  /** A request with the login attached. Renews the login once if the backend says it ran out. */
  async request(path: string, init: RequestInit = {}): Promise<Response> {
    if (!this.accessToken && !(await this.restore())) throw new AuthError();
    const sentWith = this.accessToken;
    let response = await this.send(path, withToken(init, sentWith));
    if (response.status === 401) {
      // Another request may already have renewed the login while this one was on its way.
      // Renewing again would use a refresh token that was already used, which the server treats as theft.
      if (this.accessToken === sentWith) await this.renew();
      response = await this.send(path, withToken(init, this.accessToken));
      if (response.status === 401) throw new AuthError();
    }
    return this.checked(response);
  }

  async json<T>(path: string, init: RequestInit = {}): Promise<T> {
    return (await (await this.request(path, init)).json()) as T;
  }

  private async startSession(path: string, body: object): Promise<User> {
    const response = await this.checked(await this.send(path, jsonBody(body)));
    await this.adopt((await response.json()) as Session);
    return this.user as User;
  }

  /** Trades the refresh token for a new pair. Calls that arrive meanwhile share the same trade. */
  private renew(): Promise<void> {
    this.renewing ??= this.doRenew().finally(() => (this.renewing = null));
    return this.renewing;
  }

  private async doRenew(): Promise<void> {
    if (!this.refreshToken) throw await this.signedOut();
    const response = await this.send('/auth/refresh', jsonBody({ refreshToken: this.refreshToken }));
    if (response.status === 401) throw await this.signedOut();
    await this.adopt((await this.checked(response).then((r) => r.json())) as Session);
  }

  private async adopt(session: Session): Promise<void> {
    this.accessToken = session.accessToken;
    this.refreshToken = session.refreshToken;
    this.user = session.user;
    await this.store.save(session.refreshToken);
  }

  private async forget(): Promise<void> {
    this.accessToken = null;
    this.refreshToken = null;
    this.user = null;
    await this.store.save(null);
  }

  private async signedOut(): Promise<AuthError> {
    const wasSignedIn = this.user !== null;
    await this.forget();
    if (wasSignedIn) this.onSignedOut();
    return new AuthError('Your session ended. Please sign in again.');
  }

  private async send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(`${this.baseUrl}${path}`, init);
    } catch {
      throw new Error('Cannot reach the server. Check that the backend is running.');
    }
  }

  /** Turns an error answer into an Error with the server's message */
  private async checked(response: Response): Promise<Response> {
    if (response.ok) return response;
    let message = `The server answered ${response.status}`;
    try {
      const body = (await response.json()) as { message?: string | string[] };
      if (body.message) message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    } catch {
      // not JSON: keep the generic message
    }
    throw new Error(message);
  }
}

const jsonBody = (body: object): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

function withToken(init: RequestInit, token: string | null): RequestInit {
  return { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } };
}
