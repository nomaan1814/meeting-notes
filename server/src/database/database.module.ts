import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { EnvironmentVariables } from '../config/env';
import { RefreshToken, User } from '../features/auth';
import { Meeting, TranscriptLine } from '../features/meetings';
import { InitialSchema1766500000000 } from './migrations/1766500000000-initial-schema';
import { NotesAndTranscriptStatus1766600000000 } from './migrations/1766600000000-notes-and-transcript-status';

/** The Postgres connection. The tables come from migrations only, never from `synchronize`. */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        type: 'postgres' as const,
        url: config.get('DATABASE_URL', { infer: true }),
        entities: [User, RefreshToken, Meeting, TranscriptLine],
        migrations: [InitialSchema1766500000000, NotesAndTranscriptStatus1766600000000],
        migrationsRun: true,
        synchronize: false,
      }),
    }),
  ],
})
export class DatabaseModule {}
