import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import fs from 'node:fs/promises';
import { DataSource, Repository } from 'typeorm';
import type { EnvironmentVariables } from '../../config/env';
import { AudioStorage, Meeting, TranscriptLine } from '../meetings';
import { FileTranscriber, TranscriptionError } from '../transcription';
import { hasSpeech } from './speech';
import { isUsable } from './transcript-text';

const WAV_HEADER_BYTES = 44;
const BYTES_PER_SECOND = 32000;
const WINDOW_SECONDS = 30;
const WINDOW_BYTES = WINDOW_SECONDS * BYTES_PER_SECOND;
const MIN_BYTES = BYTES_PER_SECOND; // under a second is not worth a request

@Injectable()
export class RetranscribeService {
  private readonly logger = new Logger(RetranscribeService.name);

  constructor(
    @InjectRepository(Meeting) private readonly meetings: Repository<Meeting>,
    private readonly dataSource: DataSource,
    private readonly storage: AudioStorage,
    private readonly transcriber: FileTranscriber,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Transcribes the saved audio of a meeting from the start. The old transcript is replaced only
   * when every part is done. Never throws: the result is in the meeting's status.
   */
  async run(meetingId: string): Promise<void> {
    try {
      await this.transcribeAll(meetingId);
    } catch (err) {
      this.logger.warn(
        `meeting=${meetingId} transcribe failed code=${err instanceof TranscriptionError ? err.code : 'error'}`,
      );
      await this.meetings.update({ id: meetingId }, { transcriptStatus: 'failed' });
    }
  }

  private async transcribeAll(meetingId: string): Promise<void> {
    const meeting = await this.meetings.findOneBy({ id: meetingId });
    if (!meeting || meeting.deletedAt) return;

    const file = await fs.open(this.storage.pathOf(meeting.audioFileName), 'r');
    try {
      const { size } = await file.stat();
      const windows = Math.ceil(Math.max(0, size - WAV_HEADER_BYTES) / WINDOW_BYTES);
      const read = async (index: number): Promise<Buffer> => {
        const buffer = Buffer.alloc(WINDOW_BYTES);
        const { bytesRead } = await file.read(
          buffer,
          0,
          WINDOW_BYTES,
          WAV_HEADER_BYTES + index * WINDOW_BYTES,
        );
        return buffer.subarray(0, bytesRead);
      };

      // First find the parts that have speech, so the progress is honest
      const toSend: number[] = [];
      for (let i = 0; i < windows; i++) {
        const pcm = await read(i);
        if (pcm.length >= MIN_BYTES && hasSpeech(pcm)) toSend.push(i);
      }
      await this.meetings.update(
        { id: meetingId },
        { transcribeDone: 0, transcribeTotal: toSend.length },
      );

      const lines: Array<{ sequence: number; startSeconds: number; text: string }> = [];
      for (const [done, index] of toSend.entries()) {
        if (!(await this.stillWanted(meetingId))) return this.backOff(meetingId);
        const text = await this.transcribeWithRetries(await read(index));
        if (text.trim())
          lines.push({ sequence: index, startSeconds: index * WINDOW_SECONDS, text: text.trim() });
        await this.meetings.update({ id: meetingId }, { transcribeDone: done + 1 });
      }
      if (!(await this.stillWanted(meetingId))) return this.backOff(meetingId);

      await this.dataSource.transaction(async (manager) => {
        await manager.delete(TranscriptLine, { meetingId });
        if (lines.length) {
          await manager.insert(
            TranscriptLine,
            lines.map((l) => ({ ...l, meetingId, track: 'mixed' as const, error: null })),
          );
        }
        await manager.update(
          Meeting,
          { id: meetingId },
          {
            transcriptStatus: lines.some((l) => isUsable({ ...l, track: 'mixed' }))
              ? 'ready'
              : 'missing',
            // The notes are written again from the new transcript
            aiNotesStatus: 'pending',
            aiNotes: null,
          },
        );
      });
      this.logger.log(
        `meeting=${meetingId} transcribed parts=${toSend.length} lines=${lines.length}`,
      );
    } finally {
      await file.close();
    }
  }

  /** One part. Waits and tries again when the provider is busy or the network fails. */
  private async transcribeWithRetries(pcm: Buffer): Promise<string> {
    const retries = this.config.get('RETRANSCRIBE_MAX_RETRIES', { infer: true });
    const waitMs = this.config.get('RETRANSCRIBE_RETRY_SECONDS', { infer: true }) * 1000;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.transcriber.transcribe(pcm);
      } catch (err) {
        const retryable =
          err instanceof TranscriptionError &&
          ['rate_limited', 'provider_failed', 'timeout'].includes(err.code);
        if (!retryable || attempt >= retries) throw err;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
  }

  /** Whether the meeting still exists and is not in the trash */
  private async stillWanted(meetingId: string): Promise<boolean> {
    const meeting = await this.meetings.findOne({
      where: { id: meetingId },
      select: { id: true, deletedAt: true },
    });
    return !!meeting && !meeting.deletedAt;
  }

  /** The meeting was deleted while running: leave the transcript as it was and say what it is */
  private async backOff(meetingId: string): Promise<void> {
    const lines = await this.dataSource.getRepository(TranscriptLine).findBy({ meetingId });
    await this.meetings.update(
      { id: meetingId },
      { transcriptStatus: lines.some((l) => isUsable(l)) ? 'ready' : 'missing' },
    );
  }
}
