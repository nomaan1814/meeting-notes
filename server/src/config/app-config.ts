import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './env';

/**
 * Reads and checks the environment. The returned promise rejects if something
 * required is missing, and Nest then refuses to start.
 */
export const appConfig = () => {
  const loaded = ConfigModule.forRoot({
    isGlobal: true,
    validate: validateEnv,
    // Tests must not read the real .env file
    ignoreEnvFile: process.env.NODE_ENV === 'test',
  });
  // The error is reported when Nest starts. This only stops Node from
  // treating it as unhandled before then.
  loaded.catch(() => undefined);
  return loaded;
};
