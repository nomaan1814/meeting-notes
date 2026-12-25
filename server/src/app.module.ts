import { Module } from '@nestjs/common';
import { appConfig } from './config/app-config';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './features/auth';
import { MeetingsModule } from './features/meetings';
import { TranscriptionModule } from './features/transcription';

@Module({
  imports: [appConfig(), DatabaseModule, AuthModule, MeetingsModule, TranscriptionModule],
})
export class AppModule {}
