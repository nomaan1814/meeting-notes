import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GroqModule } from '../../providers/groq';
import { AuthModule } from '../auth';
import { Meeting, MeetingsModule, TranscriptLine } from '../meetings';
import { TranscriptionModule } from '../transcription';
import { AskService } from './ask.service';
import { JobRunner } from './job-runner.service';
import { NotesController } from './notes.controller';
import { NotesService } from './notes.service';
import { RetranscribeService } from './retranscribe.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Meeting, TranscriptLine]),
    AuthModule,
    GroqModule,
    MeetingsModule,
    TranscriptionModule,
  ],
  controllers: [NotesController],
  providers: [NotesService, RetranscribeService, AskService, JobRunner],
  exports: [JobRunner],
})
export class NotesModule {}
