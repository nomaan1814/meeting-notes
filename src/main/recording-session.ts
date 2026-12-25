// One recording from start to save: the recorder plus live transcription.
import type { WebContents } from 'electron';
import { Channel } from '../shared/channels';
import type { AudioSources, MeetingInput, StopResult } from '../shared/types';
import { api } from './api/backend';
import { meetingsApi } from './api/meetings';
import * as recorder from './audio/recorder';
import { TRANSCRIPTION_URL } from './config';
import * as local from './storage/local';
import { TranscriptionClient } from './transcription/client';
import { LiveTranscription } from './transcription/live-transcription';

const meetings = meetingsApi(api);
let live: LiveTranscription | null = null;

export async function start(sources: AudioSources, window: WebContents): Promise<void> {
  await recorder.start(sources);

  const send = (channel: string, payload: unknown) => {
    if (!window.isDestroyed()) window.send(channel, payload);
  };
  live = new LiveTranscription({
    // The address holds the login token, so it is made at the moment of connecting
    client: new TranscriptionClient(async () => `${TRANSCRIPTION_URL}?token=${await api.freshAccessToken()}`),
    takeWindow: recorder.takeWindow,
    emitLine: (line) => send(Channel.transcriptLine, line),
    emitStatus: (status) => send(Channel.transcriptStatus, status),
  });
  live.start();
}

export function setPaused(paused: boolean): void {
  recorder.setPaused(paused);
}

/** Stops, waits for the transcript, uploads the meeting and returns its id. If the upload fails, keeps it on this computer. */
export async function stop(info: MeetingInput): Promise<StopResult> {
  const session = live;
  live = null;
  let wav: Buffer;
  let transcript;
  try {
    const stopped = await recorder.stop();
    wav = stopped.wav;
    transcript = (await session?.finish(stopped.tail)) ?? [];
  } catch (err) {
    session?.cancel();
    throw err;
  }

  try {
    return { id: await meetings.create(wav, { ...info, transcript }) };
  } catch (err) {
    await local.save(wav, info, transcript); // never lose a recording
    const reason = err instanceof Error ? err.message : 'Unknown error';
    return { id: null, message: `The meeting is saved on this computer and will be uploaded later. (${reason})` };
  }
}

export function cancel(): void {
  live?.cancel();
  live = null;
  recorder.cancel();
}
