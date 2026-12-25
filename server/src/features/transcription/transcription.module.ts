import { Module } from '@nestjs/common';
import { TokensModule } from '../auth';
import { FileTranscriber } from './file-transcriber';
import { GroqClient } from './groq.client';
import { HTTP_FETCH } from './http-fetch';
import { TranscriptionGateway } from './transcription.gateway';
import { TranscriptionService } from './transcription.service';

@Module({
  imports: [TokensModule],
  providers: [
    TranscriptionGateway,
    TranscriptionService,
    GroqClient,
    FileTranscriber,
    { provide: HTTP_FETCH, useValue: fetch },
  ],
  exports: [FileTranscriber],
})
export class TranscriptionModule {}
