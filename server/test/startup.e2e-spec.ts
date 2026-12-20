import { appConfig } from '../src/config/app-config';

describe('Start-up', () => {
  const key = process.env.GROQ_API_KEY;
  afterEach(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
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
