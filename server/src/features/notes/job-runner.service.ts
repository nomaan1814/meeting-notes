import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import type { EnvironmentVariables } from '../../config/env';
import { Meeting } from '../meetings';
import { NotesService } from './notes.service';
import { RetranscribeService } from './retranscribe.service';

/**
 * Does the slow work one job at a time for the whole backend: first saved recordings that need
 * transcribing, then notes. The jobs are marked in the database, so a restart loses nothing.
 */
@Injectable()
export class JobRunner implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobRunner.name);
  private timer: ReturnType<typeof setInterval> | undefined;
  private busy: Promise<void> | null = null;

  constructor(
    @InjectRepository(Meeting) private readonly meetings: Repository<Meeting>,
    private readonly notes: NotesService,
    private readonly retranscribe: RetranscribeService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    // A restart interrupted these: they start again (AC-10, AC-28)
    await this.meetings.update({ aiNotesStatus: 'generating' }, { aiNotesStatus: 'pending' });

    const interval = this.config.get('WORKER_POLL_MS', { infer: true });
    if (interval > 0) {
      this.timer = setInterval(() => void this.tick(), interval);
      this.timer.unref();
    }
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.busy?.catch(() => undefined);
  }

  /** Does every job that is waiting. Only one run at a time. */
  tick(): Promise<void> {
    this.busy ??= this.drain().finally(() => (this.busy = null));
    return this.busy;
  }

  private async drain(): Promise<void> {
    try {
      while (await this.runNext()) {
        // keep going until nothing is waiting
      }
    } catch (err) {
      this.logger.warn(`worker stopped: ${err instanceof Error ? err.name : 'error'}`);
    }
  }

  /** Runs one job. Returns false when there is nothing to do. */
  private async runNext(): Promise<boolean> {
    const toTranscribe = await this.meetings.findOne({
      where: { transcriptStatus: 'transcribing', deletedAt: IsNull() },
      order: { createdAt: 'ASC' },
      select: { id: true },
    });
    if (toTranscribe) {
      await this.retranscribe.run(toTranscribe.id);
      return true;
    }

    const needsNotes = await this.meetings.findOne({
      where: {
        aiNotesStatus: 'pending',
        deletedAt: IsNull(),
        transcriptStatus: Not('transcribing'),
      },
      order: { createdAt: 'ASC' },
      select: { id: true },
    });
    if (needsNotes) {
      await this.notes.generate(needsNotes.id);
      return true;
    }
    return false;
  }
}
