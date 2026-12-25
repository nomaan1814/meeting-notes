import { validateEnv } from './env';

const required = { DATABASE_URL: 'postgres://u:p@localhost:5432/db', JWT_SECRET: 'x'.repeat(32) };

describe('validateEnv', () => {
  it('AC-13: refuses to start without GROQ_API_KEY', () => {
    expect(() => validateEnv({})).toThrow('GROQ_API_KEY');
  });

  it('AC-13: refuses an empty GROQ_API_KEY', () => {
    expect(() => validateEnv({ GROQ_API_KEY: '' })).toThrow('GROQ_API_KEY');
  });

  it('does not put the key in the error message', () => {
    expect(() => validateEnv({ ...required, GROQ_API_KEY: 'sk-secret', PORT: 'abc' })).toThrow(
      /PORT/,
    );
    try {
      validateEnv({ ...required, GROQ_API_KEY: 'sk-secret', PORT: 'abc' });
    } catch (err) {
      expect(String(err)).not.toContain('sk-secret');
    }
  });

  it('uses the defaults from the spec', () => {
    const env = validateEnv({ ...required, GROQ_API_KEY: 'k' });
    expect(env).toMatchObject({
      GROQ_TRANSCRIPTION_MODEL: 'whisper-large-v3',
      TRANSCRIPTION_TIMEOUT_MS: 55000,
      RETRY_DELAY_MS: 1000,
      HOST: '127.0.0.1',
      PORT: 5000,
      MAX_CHUNK_BYTES: 1920000,
      MAX_IN_FLIGHT: 6,
      AUDIO_DIR: './data/audio',
      ACCESS_TOKEN_MINUTES: 60,
      REFRESH_TOKEN_DAYS: 30,
      TRASH_DAYS: 2,
      MAX_AUDIO_BYTES: 500000000,
    });
  });

  it('reads numbers from text', () => {
    expect(validateEnv({ ...required, GROQ_API_KEY: 'k', PORT: '4000' }).PORT).toBe(4000);
  });

  it('refuses to start without DATABASE_URL', () => {
    expect(() => validateEnv({ GROQ_API_KEY: 'k', JWT_SECRET: 'x'.repeat(32) })).toThrow(
      'DATABASE_URL',
    );
  });

  it('refuses a JWT_SECRET shorter than 32 characters, without printing it', () => {
    const run = () => validateEnv({ ...required, GROQ_API_KEY: 'k', JWT_SECRET: 'short-secret' });
    expect(run).toThrow('JWT_SECRET');
    try {
      run();
    } catch (err) {
      expect(String(err)).not.toContain('short-secret');
    }
  });
});
