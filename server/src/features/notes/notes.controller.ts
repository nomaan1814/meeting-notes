import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CurrentUserId, JwtAuthGuard } from '../auth';
import { Meeting } from '../meetings';
import { AskService } from './ask.service';
import { AskDto } from './dto';
import { JobRunner } from './job-runner.service';

const uuid = new ParseUUIDPipe();

@Controller('meetings')
@UseGuards(JwtAuthGuard)
export class NotesController {
  constructor(
    @InjectRepository(Meeting) private readonly meetings: Repository<Meeting>,
    private readonly ask: AskService,
    private readonly runner: JobRunner,
  ) {}

  /** Write the notes again */
  @Post(':id/notes')
  @HttpCode(202)
  async notes(
    @CurrentUserId() userId: string,
    @Param('id', uuid) id: string,
  ): Promise<{ status: string }> {
    const meeting = await this.owned(userId, id);
    if (meeting.aiNotesStatus === 'generating')
      throw new ConflictException('The notes are being written');
    await this.meetings.update({ id }, { aiNotesStatus: 'pending' });
    void this.runner.tick();
    return { status: 'pending' };
  }

  /** Transcribe the saved audio again. The notes follow. */
  @Post(':id/transcribe')
  @HttpCode(202)
  async transcribe(
    @CurrentUserId() userId: string,
    @Param('id', uuid) id: string,
  ): Promise<{ status: string }> {
    const meeting = await this.owned(userId, id);
    if (meeting.transcriptStatus === 'transcribing')
      throw new ConflictException('The recording is being transcribed');
    await this.meetings.update(
      { id },
      { transcriptStatus: 'transcribing', transcribeDone: 0, transcribeTotal: null },
    );
    void this.runner.tick();
    return { status: 'transcribing' };
  }

  @Post(':id/ask')
  @HttpCode(200)
  async askQuestion(
    @CurrentUserId() userId: string,
    @Param('id', uuid) id: string,
    @Body() body: AskDto,
  ): Promise<{ answer: string }> {
    return { answer: await this.ask.ask(userId, id, body.question, body.history) };
  }

  private async owned(userId: string, id: string): Promise<Meeting> {
    const meeting = await this.meetings.findOneBy({ id, userId, deletedAt: IsNull() });
    if (!meeting) throw new NotFoundException();
    return meeting;
  }
}
