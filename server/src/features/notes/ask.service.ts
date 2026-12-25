import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import type { EnvironmentVariables } from '../../config/env';
import { ChatError, GroqChatClient, type ChatMessage } from '../../providers/groq';
import { Meeting, TranscriptLine } from '../meetings';
import type { HistoryMessageDto } from './dto';
import { askContext, askSystemPrompt } from './notes.prompt';
import type { Notes } from './notes.schema';
import { bestLines, toTranscriptText, usableLines } from './transcript-text';

const MINUTE_MS = 60_000;

@Injectable()
export class AskService {
  private readonly logger = new Logger(AskService.name);
  private readonly recent = new Map<string, number[]>(); // user -> times of their latest questions

  constructor(
    @InjectRepository(Meeting) private readonly meetings: Repository<Meeting>,
    @InjectRepository(TranscriptLine) private readonly lines: Repository<TranscriptLine>,
    private readonly chat: GroqChatClient,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async ask(
    userId: string,
    meetingId: string,
    question: string,
    history: HistoryMessageDto[],
  ): Promise<string> {
    const text = question.trim();
    if (!text) throw new BadRequestException('Type a question');

    const meeting = await this.meetings.findOneBy({ id: meetingId, userId, deletedAt: IsNull() });
    if (!meeting) throw new NotFoundException();
    this.countQuestion(userId);

    const maxChars = this.config.get('ASK_MAX_CONTEXT_CHARS', { infer: true });
    const lines = usableLines(await this.lines.findBy({ meetingId }));
    const whole = toTranscriptText(lines);
    const partial = whole.length > maxChars;
    const context = partial ? toTranscriptText(bestLines(lines, text, maxChars)) : whole;
    const notes = meeting.aiNotesStatus === 'ready' ? (meeting.aiNotes as Notes | null) : null;

    const messages: ChatMessage[] = [
      { role: 'system', content: askSystemPrompt() },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: `${askContext(notes, context, partial)}\n\nQuestion: ${text}` },
    ];

    try {
      return (await this.chat.complete(messages, { temperature: 0.2 })).trim();
    } catch (err) {
      // Neither the question nor the answer is logged
      this.logger.warn(
        `meeting=${meetingId} ask failed code=${err instanceof ChatError ? err.code : 'error'}`,
      );
      throw new BadGatewayException(
        err instanceof ChatError ? err.message : 'The AI service failed.',
      );
    }
  }

  /** At most ASK_PER_MINUTE questions a minute for each user */
  private countQuestion(userId: string): void {
    const now = Date.now();
    const times = (this.recent.get(userId) ?? []).filter((t) => now - t < MINUTE_MS);
    if (times.length >= this.config.get('ASK_PER_MINUTE', { infer: true })) {
      throw new HttpException('Too many questions. Wait a moment.', HttpStatus.TOO_MANY_REQUESTS);
    }
    times.push(now);
    this.recent.set(userId, times);
  }
}
