// One recording from start to save: the recorder plus live transcription.
import type { WebContents } from 'electron';
import { Channel } from '../shared/channels';
import type { AudioSources, MeetingInput } from '../shared/types';
import * as recorder from './audio/recorder';
import { BACKEND_URL } from './config';
import * as meetings from './storage/meetings';
import { TranscriptionClient } from './transcription/client';
import { LiveTranscription } from './transcription/live-transcription';

let live: LiveTranscription | null = null;

export async function start(sources: AudioSources, window: WebContents): Promise<void> {
  await recorder.start(sources);

  const send = (channel: string, payload: unknown) => {
    if (!window.isDestroyed()) window.send(channel, payload);
  };
  live = new LiveTranscription({
    client: new TranscriptionClient(BACKEND_URL),
    takeWindow: recorder.takeWindow,
    emitLine: (line) => send(Channel.transcriptLine, line),
    emitStatus: (status) => send(Channel.transcriptStatus, status),
  });
  live.start();
}

export function setPaused(paused: boolean): void {
  recorder.setPaused(paused);
}

/** Stops, waits for the transcript, saves the meeting and returns its id */
export async function stop(info: MeetingInput): Promise<string> {
  const session = live;
  live = null;
  try {
    const { wav, tail } = await recorder.stop();
    const transcript = (await session?.finish(tail)) ?? [];
    return await meetings.create(wav, info, transcript);
  } catch (err) {
    session?.cancel();
    throw err;
  }
}

export function cancel(): void {
  live?.cancel();
  live = null;
  recorder.cancel();
}
