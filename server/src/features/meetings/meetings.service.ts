import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, LessThan, Not, Repository } from 'typeorm';
import { BYTES_PER_SECOND } from './audio';
import { AudioStorage } from './audio-storage';
import type { CreateMeetingDto, UpdateMeetingDto } from './dto';
import { Meeting } from './meeting.entity';
import { TranscriptLine } from './transcript-line.entity';
import type { EnvironmentVariables } from '../../config/env';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface MeetingSummary {
  id: string;
  title: string;
  notes: string;
  bookmarks: number[];
  seconds: number;
  createdAt: string;
  aiNotesStatus: string;
  transcriptStatus: string;
  /** Progress of "transcribe again", while it runs */
  transcribeDone?: number;
  transcribeTotal?: number;
  /** Only meetings in the trash have these */
  deletedAt?: string;
  purgeAt?: string;
}

export interface MeetingDetails extends MeetingSummary {
  transcript: Array<{
    sequence: number;
    track: 'mic' | 'system' | 'mixed';
    startSeconds: number;
    text: string;
    error?: string;
  }>;
  /** The notes written by the AI (the user's own notes are `notes`) */
  aiNotes: object | null;
}

/** "100%" must find "100%", not everything */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** When a meeting put in the trash at `deletedAt` is removed for good */
export function purgeAt(deletedAt: Date, trashDays: number): Date {
  return new Date(deletedAt.getTime() + trashDays * DAY_MS);
}

@Injectable()
export class MeetingsService {
  private readonly logger = new Logger(MeetingsService.name);

  constructor(
    @InjectRepository(Meeting) private readonly meetings: Repository<Meeting>,
    private readonly dataSource: DataSource,
    private readonly storage: AudioStorage,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Saves a meeting whose audio file is already in the audio folder.
   * If anything fails, the file is removed again.
   */
  async create(userId: string, data: CreateMeetingDto, fileName: string): Promise<MeetingSummary> {
    try {
      const audioBytes = await this.storage.inspect(fileName);
      if (audioBytes === null || audioBytes <= 0) {
        throw new BadRequestException('The audio must be a 16 kHz, mono, 16-bit WAV file');
      }
      const createdAt = data.createdAt ? new Date(data.createdAt) : new Date();
      if (Number.isNaN(createdAt.getTime()))
        throw new BadRequestException('createdAt is not a date');

      const saved = await this.dataSource.transaction(async (manager) => {
        const meeting = await manager.save(
          manager.create(Meeting, {
            userId,
            title: data.title.trim() || 'Untitled meeting',
            notes: data.notes,
            bookmarks: data.bookmarks,
            seconds: Math.round(audioBytes / BYTES_PER_SECOND),
            audioFileName: fileName,
            createdAt,
            deletedAt: null,
            // "ready" only if some line has words. The AI notes are written afterwards by the notes feature.
            transcriptStatus: data.transcript.some((l) => !l.error && l.text.trim())
              ? 'ready'
              : 'missing',
            aiNotesStatus: 'pending',
          }),
        );
        if (data.transcript.length) {
          await manager.insert(
            TranscriptLine,
            data.transcript.map((line) => ({
              meetingId: meeting.id,
              sequence: line.sequence,
              track: line.track,
              startSeconds: line.startSeconds,
              text: line.text,
              error: line.error ?? null,
            })),
          );
        }
        return meeting;
      });
      return this.summary(saved);
    } catch (err) {
      await this.storage.remove(fileName).catch(() => undefined);
      throw err;
    }
  }

  /** The user's meetings, newest first. `search` looks in the title, notes and transcript. */
  async list(userId: string, search?: string): Promise<MeetingSummary[]> {
    const query = this.meetings
      .createQueryBuilder('m')
      .where('m."userId" = :userId AND m."deletedAt" IS NULL', { userId })
      .orderBy('m."createdAt"', 'DESC');

    const text = search?.trim();
    if (text) {
      const like = `%${escapeLike(text)}%`;
      query.andWhere(
        `(m.title ILIKE :like OR m.notes ILIKE :like OR EXISTS (
           SELECT 1 FROM transcript_lines t WHERE t."meetingId" = m.id AND t.text ILIKE :like))`,
        { like },
      );
    }
    return (await query.getMany()).map((m) => this.summary(m));
  }

  async get(userId: string, id: string): Promise<MeetingDetails> {
    const meeting = await this.meetings.findOne({
      where: { id, userId, deletedAt: IsNull() },
      relations: { lines: true },
      order: { lines: { sequence: 'ASC', track: 'ASC', id: 'ASC' } },
    });
    if (!meeting) throw new NotFoundException();
    return {
      ...this.summary(meeting),
      aiNotes: meeting.aiNotes,
      transcript: meeting.lines.map((l) => ({
        sequence: l.sequence,
        track: l.track,
        startSeconds: l.startSeconds,
        text: l.text,
        ...(l.error ? { error: l.error } : {}),
      })),
    };
  }

  async update(userId: string, id: string, changes: UpdateMeetingDto): Promise<MeetingSummary> {
    const meeting = await this.meetings.findOneBy({ id, userId, deletedAt: IsNull() });
    if (!meeting) throw new NotFoundException();
    if (changes.title !== undefined) meeting.title = changes.title.trim() || 'Untitled meeting';
    if (changes.notes !== undefined) meeting.notes = changes.notes;
    return this.summary(await this.meetings.save(meeting));
  }

  /** The audio file of a meeting that is not in the trash */
  async audioPath(userId: string, id: string): Promise<string> {
    const meeting = await this.meetings.findOneBy({ id, userId, deletedAt: IsNull() });
    if (!meeting) throw new NotFoundException();
    return this.storage.pathOf(meeting.audioFileName);
  }

  async moveToTrash(userId: string, id: string): Promise<void> {
    const result = await this.meetings.update(
      { id, userId, deletedAt: IsNull() },
      { deletedAt: new Date() },
    );
    if (!result.affected) throw new NotFoundException();
  }

  async listTrash(userId: string): Promise<MeetingSummary[]> {
    const found = await this.meetings.find({
      where: { userId, deletedAt: Not(IsNull()) },
      order: { deletedAt: 'DESC' },
    });
    return found.map((m) => this.summary(m));
  }

  async restore(userId: string, id: string): Promise<void> {
    const result = await this.meetings.update(
      { id, userId, deletedAt: Not(IsNull()) },
      { deletedAt: null },
    );
    if (!result.affected) throw new NotFoundException();
  }

  /** Removes a meeting in the trash for good, with its audio file */
  async deleteForever(userId: string, id: string): Promise<void> {
    const meeting = await this.meetings.findOneBy({ id, userId, deletedAt: Not(IsNull()) });
    if (!meeting) throw new NotFoundException();
    await this.removeForever([meeting]);
  }

  async emptyTrash(userId: string): Promise<number> {
    const found = await this.meetings.findBy({ userId, deletedAt: Not(IsNull()) });
    await this.removeForever(found);
    return found.length;
  }

  /** Removes meetings that have been in the trash for longer than TRASH_DAYS */
  async purgeExpired(now = new Date()): Promise<number> {
    const days = this.config.get('TRASH_DAYS', { infer: true });
    const expired = await this.meetings.findBy({
      deletedAt: LessThan(new Date(now.getTime() - days * DAY_MS)),
    });
    await this.removeForever(expired);
    if (expired.length) this.logger.log(`Removed ${expired.length} meeting(s) from the trash`);
    return expired.length;
  }

  private async removeForever(meetings: Meeting[]): Promise<void> {
    if (!meetings.length) return;
    // Database first: a leftover file is harmless, a row without a file is not
    await this.meetings.delete(meetings.map((m) => m.id));
    await Promise.all(
      meetings.map((m) => this.storage.remove(m.audioFileName).catch(() => undefined)),
    );
  }

  private summary(m: Meeting): MeetingSummary {
    return {
      id: m.id,
      title: m.title,
      notes: m.notes,
      bookmarks: m.bookmarks,
      seconds: m.seconds,
      createdAt: m.createdAt.toISOString(),
      aiNotesStatus: m.aiNotesStatus,
      transcriptStatus: m.transcriptStatus,
      ...(m.transcriptStatus === 'transcribing'
        ? { transcribeDone: m.transcribeDone ?? 0, transcribeTotal: m.transcribeTotal ?? 0 }
        : {}),
      ...(m.deletedAt
        ? {
            deletedAt: m.deletedAt.toISOString(),
            purgeAt: purgeAt(
              m.deletedAt,
              this.config.get('TRASH_DAYS', { infer: true }),
            ).toISOString(),
          }
        : {}),
    };
  }
}
