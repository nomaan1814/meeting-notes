import { validateEnv } from './env';

describe('validateEnv', () => {
  it('AC-13: refuses to start without GROQ_API_KEY', () => {
    expect(() => validateEnv({})).toThrow('GROQ_API_KEY');
  });

  it('AC-13: refuses an empty GROQ_API_KEY', () => {
    expect(() => validateEnv({ GROQ_API_KEY: '' })).toThrow('GROQ_API_KEY');
  });

  it('does not put the key in the error message', () => {
    expect(() => validateEnv({ GROQ_API_KEY: 'sk-secret', PORT: 'abc' })).toThrow(/PORT/);
    try {
      validateEnv({ GROQ_API_KEY: 'sk-secret', PORT: 'abc' });
    } catch (err) {
      expect(String(err)).not.toContain('sk-secret');
    }
  });

  it('uses the defaults from the spec', () => {
    const env = validateEnv({ GROQ_API_KEY: 'k' });
    expect(env).toMatchObject({
      GROQ_TRANSCRIPTION_MODEL: 'whisper-large-v3',
      TRANSCRIPTION_TIMEOUT_MS: 55000,
      RETRY_DELAY_MS: 1000,
      HOST: '127.0.0.1',
      PORT: 3000,
      MAX_CHUNK_BYTES: 1920000,
      MAX_IN_FLIGHT: 6,
    });
  });

  it('reads numbers from text', () => {
    expect(validateEnv({ GROQ_API_KEY: 'k', PORT: '4000' }).PORT).toBe(4000);
  });
});
