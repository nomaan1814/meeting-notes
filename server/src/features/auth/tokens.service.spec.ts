import { JwtService } from '@nestjs/jwt';
import { TokensService } from './tokens.service';

const config = (minutes: number) => ({ get: () => minutes }) as never;
const jwt = (secret = 's'.repeat(40)) => new JwtService({ secret });

describe('TokensService', () => {
  it('AC-4: gives back the user of a valid access token', () => {
    const tokens = new TokensService(jwt(), config(60));
    expect(tokens.verifyAccess(tokens.signAccess('user-1'))).toBe('user-1');
  });

  it('AC-4: refuses an expired token', () => {
    const tokens = new TokensService(jwt(), config(-1));
    expect(tokens.verifyAccess(tokens.signAccess('user-1'))).toBeNull();
  });

  it('refuses garbage, nothing, and a token signed with another secret', () => {
    const tokens = new TokensService(jwt(), config(60));
    const other = new TokensService(jwt('o'.repeat(40)), config(60));
    expect(tokens.verifyAccess('garbage')).toBeNull();
    expect(tokens.verifyAccess(undefined)).toBeNull();
    expect(tokens.verifyAccess(other.signAccess('user-1'))).toBeNull();
  });

  it('refresh tokens are random and only their hash is kept', () => {
    const tokens = new TokensService(jwt(), config(60));
    const a = tokens.newRefreshToken();
    const b = tokens.newRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(tokens.hashRefresh(a.token));
    expect(a.hash).not.toContain(a.token);
  });
});
