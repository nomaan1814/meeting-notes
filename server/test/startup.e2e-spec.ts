import { appConfig } from '../src/config/app-config';

describe('Start-up', () => {
  const key = process.env.GROQ_API_KEY;
  beforeEach(() => {
    process.env.DATABASE_URL = 'postgres://u:p@localhost:5432/db';
    process.env.JWT_SECRET = 'x'.repeat(32);
  });
  afterEach(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
    delete process.env.DATABASE_URL;
    delete process.env.JWT_SECRET;
  });

  it('AC-13: the backend does not start when GROQ_API_KEY is missing', async () => {
    delete process.env.GROQ_API_KEY;
    await expect(appConfig()).rejects.toThrow('GROQ_API_KEY');
  });

  it('AC-13: the backend does not start when GROQ_API_KEY is empty', async () => {
    process.env.GROQ_API_KEY = '';
    await expect(appConfig()).rejects.toThrow('GROQ_API_KEY');
  });

  it('starts when the key is set', async () => {
    process.env.GROQ_API_KEY = 'test-key';
    await expect(appConfig()).resolves.toBeDefined();
  });
});
