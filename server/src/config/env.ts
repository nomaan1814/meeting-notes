import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, Min, MinLength, validateSync } from 'class-validator';

/** Every environment variable the backend reads. See docs/specs/transcription.md. */
export class EnvironmentVariables {
  @IsString()
  @IsNotEmpty()
  GROQ_API_KEY!: string;

  @IsString()
  @IsNotEmpty()
  GROQ_TRANSCRIPTION_MODEL: string = 'whisper-large-v3';

  @IsInt()
  @Min(1)
  TRANSCRIPTION_TIMEOUT_MS: number = 55000;

  @IsInt()
  @Min(0)
  RETRY_DELAY_MS: number = 1000;

  @IsString()
  @IsNotEmpty()
  HOST: string = '127.0.0.1';

  @IsInt()
  @Min(0)
  @Max(65535)
  PORT: number = 5000;

  @IsInt()
  @Min(2)
  MAX_CHUNK_BYTES: number = 1920000;

  @IsInt()
  @Min(1)
  MAX_IN_FLIGHT: number = 6;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  /** Signs the login tokens. At least 32 characters. */
  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  /** Where the audio files are kept */
  @IsString()
  @IsNotEmpty()
  AUDIO_DIR: string = './data/audio';

  @IsInt()
  @Min(1)
  ACCESS_TOKEN_MINUTES: number = 60;

  @IsInt()
  @Min(1)
  REFRESH_TOKEN_DAYS: number = 30;

  /** Deleted meetings are kept this long before they are removed for good */
  @IsInt()
  @Min(0)
  TRASH_DAYS: number = 2;

  @IsInt()
  @Min(1)
  MAX_AUDIO_BYTES: number = 500000000;
}

/** Checks the environment and fills in defaults. Throws, naming the bad variables, if it is wrong. */
export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length) {
    // Only names and rules, never the values, so a key cannot leak into a log
    const problems = errors.map(
      (e) => `${e.property} (${Object.keys(e.constraints ?? {}).join(', ')})`,
    );
    throw new Error(`Invalid environment: ${problems.join('; ')}`);
  }
  return env;
}
