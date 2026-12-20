import { Module } from '@nestjs/common';
import { GroqClient } from './groq.client';
import { HTTP_FETCH } from './http-fetch';
import { TranscriptionGateway } from './transcription.gateway';
import { TranscriptionService } from './transcription.service';

@Module({
  providers: [
    TranscriptionGateway,
    TranscriptionService,
    GroqClient,
    { provide: HTTP_FETCH, useValue: fetch },
  ],
})
export class TranscriptionModule {}
