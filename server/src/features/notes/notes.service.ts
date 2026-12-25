import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { EnvironmentVariables } from '../../config/env';
import { ChatError, GroqChatClient } from '../../providers/groq';
import { Meeting, TranscriptLine } from '../meetings';
import {
  mergeSystemPrompt,
  mergeUserPrompt,
  notesSystemPrompt,
  notesUserPrompt,
} from './notes.prompt';
import { parseNotes, type Notes } from './notes.schema';
import {
  countWords,
  splitIntoParts,
  toTranscriptText,
  usableLines,
  type Line,
} from './transcript-text';

/** Fewer words than this is not a meeting worth writing notes for */
export const MIN_WORDS = 20;

export type NotesOutcome = 'ready' | 'failed' | 'skipped';

@Injectable()
export class NotesService {
  private readonly logger = new Logger(NotesService.name);

  constructor(
    @InjectRepository(Meeting) private readonly meetings: Repository<Meeting>,
    @InjectRepository(TranscriptLine) private readonly lines: Repository<TranscriptLine>,
    private readonly chat: GroqChatClient,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Writes the notes of one meeting and saves the result. Never throws. */
  async generate(meetingId: string): Promise<NotesOutcome> {
    const meeting = await this.meetings.findOneBy({ id: meetingId });
    if (!meeting) return 'failed';
    await this.meetings.update({ id: meetingId }, { aiNotesStatus: 'generating' });

    let outcome: NotesOutcome;
    let notes: Notes | null = null;
    try {
      const lines = usableLines(await this.lines.findBy({ meetingId }));
      if (countWords(lines) < MIN_WORDS) {
        outcome = 'skipped';
      } else {
        notes = await this.write(lines, meeting.title, meeting.seconds);
        outcome = notes ? 'ready' : 'failed';
      }
    } catch (err) {
      outcome = 'failed';
      // Only the kind of failure is logged, never text from the meeting or the provider
      this.logger.warn(
        `meeting=${meetingId} notes failed code=${err instanceof ChatError ? err.code : 'error'}`,
      );
    }

    await this.meetings.update(
      { id: meetingId },
      outcome === 'ready'
        ? {
            aiNotesStatus: 'ready',
            aiNotes: notes as unknown as object,
            aiNotesGeneratedAt: new Date(),
          }
        : { aiNotesStatus: outcome, ...(outcome === 'skipped' ? { aiNotes: null } : {}) },
    );
    this.logger.log(`meeting=${meetingId} notes ${outcome}`);
    return outcome;
  }

  /** One request for a short meeting. For a long one: notes for each part, then one request to join them. */
  private async write(lines: Line[], title: string, lengthSeconds: number): Promise<Notes | null> {
    const parts = splitIntoParts(
      lines,
      this.config.get('NOTES_CHUNK_MINUTES', { infer: true }),
      this.config.get('NOTES_MAX_PART_CHARS', { infer: true }),
    );
    const meeting = { title, lengthSeconds };
    if (parts.length === 1)
      return this.ask(
        notesSystemPrompt(),
        notesUserPrompt(toTranscriptText(parts[0]), meeting),
        lengthSeconds,
      );

    const partial: Notes[] = [];
    for (const part of parts) {
      const notes = await this.ask(
        notesSystemPrompt(),
        notesUserPrompt(toTranscriptText(part), meeting),
        lengthSeconds,
      );
      if (!notes) return null;
      partial.push(notes);
    }
    return this.ask(mergeSystemPrompt(), mergeUserPrompt(partial, meeting), lengthSeconds);
  }

  /** Asks the model for notes. An answer that is not valid notes is tried once more. */
  private async ask(system: string, user: string, lengthSeconds: number): Promise<Notes | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const answer = await this.chat.complete(
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        { json: true },
      );
      const notes = parseNotes(parseJson(answer), lengthSeconds);
      if (notes) return notes;
    }
    return null;
  }
}

/** Models sometimes wrap JSON in a code fence */
function parseJson(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}
