import { BYTES_PER_SECOND, CHUNK_SECONDS } from '../../shared/audio';
import type { LiveTrack, TranscriptLine, TranscriptStatus } from '../../shared/types';
import type { AudioWindow } from '../audio/recorder';
import type { Reply, TranscriptionClient } from './client';
import { hasSpeech, isEcho } from './silence';

/** Audio shorter than this is not worth a request */
const MIN_BYTES = BYTES_PER_SECOND;
/** The backend gives up on Groq after 55 s and may retry once, so wait a little longer than that */
const FINISH_TIMEOUT_MS = 70_000;

const TRACKS: LiveTrack[] = ['mic', 'system'];

interface Options {
  client: Pick<TranscriptionClient, 'isOpen' | 'connect' | 'send' | 'close' | 'onReply' | 'onClose'>;
  /** Gives the audio recorded since the last call */
  takeWindow: () => AudioWindow;
  emitLine: (line: TranscriptLine) => void;
  emitStatus: (status: TranscriptStatus) => void;
  chunkMs?: number;
  finishTimeoutMs?: number;
}

/** Cuts the recording into windows, sends them to the backend and collects the text */
export class LiveTranscription {
  private readonly lines: TranscriptLine[] = [];
  private readonly waiting = new Map<string, number>(); // "sequence:track" -> start seconds
  private sequence = 0;
  private recordedSeconds = 0;
  private queue: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setInterval> | undefined;
  private onIdle: (() => void) | undefined;
  private unavailable = false;

  constructor(private readonly options: Options) {
    options.client.onReply = (reply) => this.handleReply(reply);
    options.client.onClose = () => this.handleClose();
  }

  start(): void {
    this.options.emitStatus({ state: 'connecting' });
    this.queue = this.queue.then(async () => {
      await this.ensureConnected();
    });
    this.timer = setInterval(
      () => this.enqueue(this.options.takeWindow()),
      this.options.chunkMs ?? CHUNK_SECONDS * 1000,
    );
  }

  /** Sends the last audio, waits for the answers and returns the whole transcript */
  async finish(tail: AudioWindow): Promise<TranscriptLine[]> {
    clearInterval(this.timer);
    this.options.emitStatus({ state: 'finishing' });
    this.enqueue(tail);
    await this.queue;

    if (this.waiting.size) {
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, this.options.finishTimeoutMs ?? FINISH_TIMEOUT_MS);
        this.onIdle = () => {
          clearTimeout(timeout);
          resolve();
        };
      });
      this.failAllWaiting('The transcription server did not answer in time.');
    }

    this.options.client.close();
    return [...this.lines].sort(
      (a, b) => a.sequence - b.sequence || TRACKS.indexOf(a.track as LiveTrack) - TRACKS.indexOf(b.track as LiveTrack),
    );
  }

  /** Stops without waiting for anything */
  cancel(): void {
    clearInterval(this.timer);
    this.options.client.close();
  }

  private enqueue(window: AudioWindow): void {
    this.queue = this.queue.then(() => this.sendWindow(window));
  }

  private async ensureConnected(): Promise<boolean> {
    if (this.options.client.isOpen) return true;
    try {
      await this.options.client.connect();
      this.unavailable = false;
      this.options.emitStatus({ state: 'live' });
      return true;
    } catch {
      this.markUnavailable();
      return false;
    }
  }

  private markUnavailable(): void {
    if (this.unavailable) return;
    this.unavailable = true;
    this.options.emitStatus({
      state: 'unavailable',
      message: 'Cannot reach the transcription server. The audio is still being recorded.',
    });
  }

  private async sendWindow(window: AudioWindow): Promise<void> {
    const length = Math.max(...TRACKS.map((t) => window[t]?.length ?? 0));
    if (length === 0) return; // paused, or nothing recorded

    const sequence = this.sequence++;
    const startSeconds = this.recordedSeconds;
    this.recordedSeconds += length / BYTES_PER_SECOND;

    for (const track of TRACKS) {
      const pcm = window[track];
      if (!pcm || pcm.length < MIN_BYTES || !hasSpeech(pcm)) continue; // nothing to transcribe
      // The microphone often hears the speakers: don't transcribe the same speech twice
      const system = window.system;
      if (track === 'mic' && system && hasSpeech(system) && isEcho(pcm, system)) continue;

      if (!(await this.ensureConnected())) {
        this.addLine({ sequence, startSeconds, track, text: '', error: 'Could not reach the transcription server.' });
        continue;
      }
      this.waiting.set(`${sequence}:${track}`, startSeconds);
      this.options.client.send(track, sequence, pcm);
    }
  }

  private handleReply(reply: Reply): void {
    if (reply.sequence === null || reply.track === null) return;
    const key = `${reply.sequence}:${reply.track}`;
    const startSeconds = this.waiting.get(key);
    if (startSeconds === undefined) return;

    this.waiting.delete(key);
    const line = { sequence: reply.sequence, startSeconds, track: reply.track };
    this.addLine(
      reply.type === 'transcript'
        ? { ...line, text: reply.text.trim() }
        : { ...line, text: '', error: reply.message },
    );
    if (!this.waiting.size) this.onIdle?.();
  }

  private handleClose(): void {
    this.markUnavailable();
    this.failAllWaiting('The connection to the transcription server was lost.');
  }

  private failAllWaiting(message: string): void {
    for (const [key, startSeconds] of this.waiting) {
      const [sequence, track] = key.split(':');
      this.addLine({ sequence: Number(sequence), startSeconds, track: track as LiveTrack, text: '', error: message });
    }
    this.waiting.clear();
    this.onIdle?.();
  }

  private addLine(line: TranscriptLine): void {
    this.lines.push(line);
    this.options.emitLine(line);
  }
}
