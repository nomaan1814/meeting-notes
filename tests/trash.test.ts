import { describe, expect, it } from 'vitest';
import { timeLeft } from '../src/renderer/src/lib/format';
import { errorMessage } from '../src/renderer/src/lib/errors';

const now = Date.parse('2026-12-25T10:00:00Z');
const in_ = (minutes: number) => new Date(now + minutes * 60000).toISOString();

describe('timeLeft', () => {
  it('says how long until a deleted meeting is removed', () => {
    expect(timeLeft(in_(48 * 60), now)).toBe('Removed in 48 hours');
    expect(timeLeft(in_(61), now)).toBe('Removed in 1 hour');
    expect(timeLeft(in_(25), now)).toBe('Removed in 25 minutes');
    expect(timeLeft(in_(1), now)).toBe('Removed in 1 minute');
  });

  it('says "soon" when the time has come, and nothing without a date', () => {
    expect(timeLeft(in_(-5), now)).toBe('Will be removed soon');
    expect(timeLeft(undefined, now)).toBe('');
  });
});

describe('errorMessage', () => {
  it('removes the prefix Electron adds', () => {
    const err = new Error("Error invoking remote method 'auth:login': Error: Wrong email or password");
    expect(errorMessage(err)).toBe('Wrong email or password');
    expect(errorMessage(new Error('Plain'))).toBe('Plain');
    expect(errorMessage('text')).toBe('text');
  });
});
