import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import type { EnvironmentVariables } from '../../config/env';

/** Makes and checks the login tokens. It needs no database. */
@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  signAccess(userId: string): string {
    const minutes = this.config.get('ACCESS_TOKEN_MINUTES', { infer: true });
    return this.jwt.sign({ sub: userId }, { expiresIn: minutes * 60 });
  }

  /** The user the token belongs to, or null if it is missing, wrong or expired */
  verifyAccess(token: string | undefined | null): string | null {
    if (!token) return null;
    try {
      const payload = this.jwt.verify<{ sub?: unknown }>(token);
      return typeof payload.sub === 'string' ? payload.sub : null;
    } catch {
      return null;
    }
  }

  newRefreshToken(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashRefresh(token) };
  }

  hashRefresh(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
