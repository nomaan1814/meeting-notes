// Live recording screen
import { bookmarkChip } from '../lib/bookmark';
import { $ } from '../lib/dom';
import { clock } from '../lib/format';
import { transcriptLine } from '../lib/transcript';
import type { TranscriptLine } from '../../../shared/types';
import { errorMessage } from '../lib/errors';
import { show } from '../router';
import { openMeeting } from './notes';

let recording = false;
let paused = false;
let seconds = 0;
let bookmarks: number[] = [];
let ticker: number | undefined;
let finishing = false;

function render(): void {
  $('start').textContent = recording ? 'Stop and save' : 'Start recording';
  $('pause').hidden = !recording;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('rec-dot').hidden = !recording;
  $<HTMLButtonElement>('bookmark').disabled = !recording;
  $<HTMLInputElement>('mic').disabled = recording;
  $<HTMLInputElement>('system').disabled = recording;
  $('go-record').textContent = recording ? 'Back to recording' : 'Start recording';
  $('timer').textContent = finishing
    ? 'Finishing the transcript...'
    : recording
      ? `${paused ? 'Paused' : 'Recording'} ${clock(seconds)}`
      : 'Not recording';
}

const STATUS_TEXT = {
  connecting: 'Connecting to the transcription server...',
  live: 'Transcribing live.',
  unavailable: 'Transcription is not available.',
  finishing: 'Finishing the transcript...',
} as const;

/** Adds a line in its place: by window, then mic before others */
function insertLine(line: TranscriptLine): void {
  const container = $('live-transcript');
  const key = line.sequence * 2 + (line.track === 'mic' ? 0 : 1);
  const element = transcriptLine(line);
  element.dataset.key = String(key);
  const after = [...container.children].find((child) => Number((child as HTMLElement).dataset.key) > key);
  container.insertBefore(element, after ?? null);
}

async function startRecording(): Promise<void> {
  await window.recorder.start({
    mic: $<HTMLInputElement>('mic').checked,
    system: $<HTMLInputElement>('system').checked,
  });
  recording = true;
  paused = false;
  seconds = 0;
  $('live-transcript').replaceChildren();
  $('live-empty').hidden = false;
  $('transcript-status').textContent = '';
  let last = Date.now();
  ticker = window.setInterval(() => {
    const now = Date.now();
    if (!paused) seconds += (now - last) / 1000;
    last = now;
    render();
  }, 250);
}

async function stopRecording(): Promise<void> {
  const title = $<HTMLInputElement>('title');
  const notes = $<HTMLTextAreaElement>('quick-notes');
  window.clearInterval(ticker);
  recording = false;
  finishing = true;
  render();

  const result = await window.recorder.stop({
    title: title.value.trim() || 'Untitled meeting',
    notes: notes.value,
    bookmarks,
  });

  title.value = '';
  notes.value = '';
  bookmarks = [];
  $('live-bookmarks').replaceChildren();
  finishing = false;
  if (result.id === null) {
    // Saved on this computer; it uploads later
    $('record-error').textContent = result.message;
    show('home');
    return;
  }
  await openMeeting(result.id);
}

async function toggleRecording(): Promise<void> {
  const button = $<HTMLButtonElement>('start');
  button.disabled = true;
  $('record-error').textContent = '';
  try {
    await (recording ? stopRecording() : startRecording());
  } catch (err) {
    finishing = false;
    $('record-error').textContent = errorMessage(err);
  } finally {
    button.disabled = false;
    render();
  }
}

export function initRecord(): void {
  window.transcript.onLine((line) => {
    $('live-empty').hidden = true;
    insertLine(line);
  });
  window.transcript.onStatus((status) => {
    $('transcript-status').textContent = status.message ?? STATUS_TEXT[status.state];
  });

  $('start').addEventListener('click', toggleRecording);

  $('go-record').addEventListener('click', () => {
    show('record');
    if (!recording) toggleRecording();
  });

  $('pause').addEventListener('click', async () => {
    paused = !paused;
    await window.recorder.pause(paused);
    render();
  });

  $('bookmark').addEventListener('click', () => {
    bookmarks.push(Math.floor(seconds));
    $('live-bookmarks').append(bookmarkChip(seconds));
  });
}
