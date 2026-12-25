import { Module, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import fs from 'node:fs';
import { diskStorage } from 'multer';
import type { EnvironmentVariables } from '../../config/env';
import { AuthModule } from '../auth';
import { AudioStorage } from './audio-storage';
import { Meeting } from './meeting.entity';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';
import { TranscriptLine } from './transcript-line.entity';

const HOUR_MS = 60 * 60 * 1000;

@Module({
  imports: [
    TypeOrmModule.forFeature([Meeting, TranscriptLine]),
    AuthModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => {
        const storage = new AudioStorage(config); // same folder as the one the service uses
        return {
          // Uploads go straight to the audio folder, never into memory
          storage: diskStorage({
            destination: (_req, _file, done) => {
              fs.mkdirSync(storage.dir, { recursive: true });
              done(null, storage.dir);
            },
            filename: (_req, _file, done) => done(null, storage.newFileName()),
          }),
          limits: { fileSize: config.get('MAX_AUDIO_BYTES', { infer: true }), files: 1 },
        };
      },
    }),
  ],
  controllers: [MeetingsController],
  providers: [MeetingsService, AudioStorage],
  exports: [AudioStorage],
})
export class MeetingsModule implements OnModuleInit, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly meetings: MeetingsService) {}

  /** Empties the expired part of the trash now, and then every hour */
  async onModuleInit(): Promise<void> {
    const purge = () => this.meetings.purgeExpired().catch(() => undefined);
    await purge();
    this.timer = setInterval(() => void purge(), HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }
}
