import { Module } from '@nestjs/common';
import { appConfig } from './config/app-config';
import { TranscriptionModule } from './features/transcription';

@Module({
  imports: [appConfig(), TranscriptionModule],
})
export class AppModule {}
