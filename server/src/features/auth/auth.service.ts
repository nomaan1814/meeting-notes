import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import type { EnvironmentVariables } from '../../config/env';
import { hashPassword, verifyPassword } from './password';
import { RefreshToken } from './refresh-token.entity';
import { TokensService } from './tokens.service';
import { User } from './user.entity';

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string };
}

const WRONG_LOGIN = 'Wrong email or password';
const DAY_MS = 24 * 60 * 60 * 1000;
// Checked when the email is unknown, so a wrong email takes as long as a wrong password
let dummyHash: Promise<string> | undefined;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RefreshToken) private readonly refreshTokens: Repository<RefreshToken>,
    private readonly tokens: TokensService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async signup(email: string, password: string): Promise<Session> {
    const normalized = email.trim().toLowerCase();
    if (await this.users.existsBy({ email: normalized })) throw this.taken();
    const user = this.users.create({
      email: normalized,
      passwordHash: await hashPassword(password),
    });
    try {
      await this.users.save(user);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw this.taken(); // two signups at once
      throw err;
    }
    return this.startSession(user);
  }

  async login(email: string, password: string): Promise<Session> {
    const user = await this.users.findOneBy({ email: email.trim().toLowerCase() });
    dummyHash ??= hashPassword('not-a-real-password');
    const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
    if (!user || !ok) throw new UnauthorizedException(WRONG_LOGIN);
    return this.startSession(user);
  }

  /** Trades a refresh token for a new pair. Each refresh token works once. */
  async refresh(token: string): Promise<Session> {
    const stored = await this.refreshTokens.findOneBy({
      tokenHash: this.tokens.hashRefresh(token),
    });
    if (!stored) throw new UnauthorizedException('Please sign in again');

    if (stored.usedAt || stored.revokedAt) {
      // Someone is using an old token: it may have been copied. End every session of this user.
      await this.revokeAll(stored.userId);
      throw new UnauthorizedException('Please sign in again');
    }
    if (stored.expiresAt.getTime() < Date.now())
      throw new UnauthorizedException('Please sign in again');

    // Mark it used only if nobody else did first
    const claimed = await this.refreshTokens.update(
      { id: stored.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    if (!claimed.affected) {
      await this.revokeAll(stored.userId);
      throw new UnauthorizedException('Please sign in again');
    }
    const user = await this.users.findOneBy({ id: stored.userId });
    if (!user) throw new UnauthorizedException('Please sign in again');
    return this.startSession(user);
  }

  async logout(token: string): Promise<void> {
    await this.refreshTokens.update(
      { tokenHash: this.tokens.hashRefresh(token), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async revokeAll(userId: string): Promise<void> {
    await this.refreshTokens.update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }

  private async startSession(user: User): Promise<Session> {
    const refresh = this.tokens.newRefreshToken();
    const days = this.config.get('REFRESH_TOKEN_DAYS', { infer: true });
    await this.refreshTokens.save(
      this.refreshTokens.create({
        userId: user.id,
        tokenHash: refresh.hash,
        expiresAt: new Date(Date.now() + days * DAY_MS),
        usedAt: null,
        revokedAt: null,
      }),
    );
    return {
      accessToken: this.tokens.signAccess(user.id),
      refreshToken: refresh.token,
      user: { id: user.id, email: user.email },
    };
  }

  private taken(): ConflictException {
    return new ConflictException('An account with this email already exists');
  }
}
