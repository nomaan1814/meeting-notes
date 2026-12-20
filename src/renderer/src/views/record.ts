// Live recording screen
import { bookmarkChip } from '../lib/bookmark';
import { $ } from '../lib/dom';
import { clock } from '../lib/format';
import { show } from '../router';
import { openMeeting } from './notes';

let recording = false;
let paused = false;
let seconds = 0;
let bookmarks: number[] = [];
let ticker: number | undefined;

function render(): void {
  $('start').textContent = recording ? 'Stop and save' : 'Start recording';
  $('pause').hidden = !recording;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('rec-dot').hidden = !recording;
  $<HTMLButtonElement>('bookmark').disabled = !recording;
  $<HTMLInputElement>('mic').disabled = recording;
  $<HTMLInputElement>('system').disabled = recording;
  $('go-record').textContent = recording ? 'Back to recording' : 'Start recording';
  $('timer').textContent = recording ? `${paused ? 'Paused' : 'Recording'} ${clock(seconds)}` : 'Not recording';
}

async function startRecording(): Promise<void> {
  await window.recorder.start({
    mic: $<HTMLInputElement>('mic').checked,
    system: $<HTMLInputElement>('system').checked,
  });
  recording = true;
  paused = false;
  seconds = 0;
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

  const id = await window.recorder.stop({
    title: title.value.trim() || 'Untitled meeting',
    notes: notes.value,
    bookmarks,
  });

  title.value = '';
  notes.value = '';
  bookmarks = [];
  $('live-bookmarks').replaceChildren();
  await openMeeting(id);
}

async function toggleRecording(): Promise<void> {
  const button = $<HTMLButtonElement>('start');
  button.disabled = true;
  $('record-error').textContent = '';
  try {
    await (recording ? stopRecording() : startRecording());
  } catch (err) {
    $('record-error').textContent = err instanceof Error ? err.message : String(err);
  } finally {
    button.disabled = false;
    render();
  }
}

export function initRecord(): void {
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
