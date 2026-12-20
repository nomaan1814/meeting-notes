// Records audio with PipeWire's pw-record tool.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { SAMPLE_RATE } from '../../shared/audio';
import type { AudioSources } from '../../shared/types';
import { mix, toWav } from './wav';

type SourceName = keyof AudioSources;

/** Audio recorded since the last cut, for each track that has any */
export type AudioWindow = Partial<Record<SourceName, Buffer>>;

interface Source {
  name: SourceName;
  child: ChildProcessWithoutNullStreams;
  chunks: Buffer[]; // everything recorded, for the saved file
  pending: Buffer[]; // recorded since the last cut, for the transcript
  error: string;
  closed: Promise<unknown>;
}

let active: Source[] = [];
let paused = false;

export function setPaused(value: boolean): void {
  paused = value;
}

function startSource(name: SourceName): Promise<Source> {
  const args = ['--raw', '--rate', String(SAMPLE_RATE), '--channels', '1', '--format', 's16'];
  // Capture the speaker/headphone output instead of the microphone
  if (name === 'system') args.push('-P', '{ stream.capture.sink = true }');
  args.push('-'); // write the audio to stdout

  const child = spawn('pw-record', args);
  const source: Source = {
    name,
    child,
    chunks: [],
    pending: [],
    error: '',
    closed: new Promise((resolve) => child.on('close', resolve)),
  };
  child.stdout.on('data', (data: Buffer) => {
    if (paused) return; // audio heard while paused is thrown away
    source.chunks.push(data);
    source.pending.push(data);
  });
  child.stderr.on('data', (data: Buffer) => (source.error += data.toString()));

  return new Promise((resolve, reject) => {
    child.once('spawn', () => resolve(source));
    child.once('error', (err) => reject(new Error(`Could not run pw-record: ${err.message}`)));
  });
}

export async function start({ mic, system }: AudioSources): Promise<void> {
  if (active.length) throw new Error('Already recording');
  const names: SourceName[] = [];
  if (mic) names.push('mic');
  if (system) names.push('system');
  if (!names.length) throw new Error('Choose at least one audio source');

  paused = false;
  try {
    for (const name of names) active.push(await startSource(name));
  } catch (err) {
    cancel();
    throw err;
  }
}

/** Hands over the audio recorded since the last cut, and starts a new window */
export function takeWindow(): AudioWindow {
  return drain(active);
}

function drain(sources: Source[]): AudioWindow {
  const window: AudioWindow = {};
  for (const source of sources) {
    if (!source.pending.length) continue;
    window[source.name] = Buffer.concat(source.pending);
    source.pending = [];
  }
  return window;
}

/** Stops recording. Returns the whole recording as a WAV file, plus the audio not yet cut into a window. */
export async function stop(): Promise<{ wav: Buffer; tail: AudioWindow }> {
  const sources = active;
  active = [];
  sources.forEach((s) => s.child.kill('SIGINT'));
  await Promise.all(sources.map((s) => s.closed));

  const pcm = mix(sources.map((s) => Buffer.concat(s.chunks)));
  if (!pcm.length) {
    const reason = sources.map((s) => s.error.trim()).filter(Boolean).join(' ');
    throw new Error(`No audio was captured. ${reason}`);
  }
  return { wav: toWav(pcm), tail: drain(sources) };
}

export function cancel(): void {
  active.forEach((s) => s.child.kill('SIGINT'));
  active = [];
}
