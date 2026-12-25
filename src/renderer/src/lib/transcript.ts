import type { TranscriptLine } from '../../../shared/types';
import { clock } from './format';

/** One line of the transcript. Passing onSeek makes its time a button. */
export function transcriptLine(line: TranscriptLine, onSeek?: (seconds: number) => void): HTMLElement {
  const row = document.createElement('div');
  row.className = line.error ? 'line failed' : 'line';

  const time = document.createElement('button');
  time.className = 'time';
  time.textContent = clock(line.startSeconds);
  if (onSeek) time.addEventListener('click', () => onSeek(line.startSeconds));
  else time.disabled = true;

  const who = document.createElement('span');
  who.className = line.track === 'system' ? 'who others' : 'who';
  who.textContent = line.track === 'mic' ? 'You' : line.track === 'system' ? 'Others' : 'Recording';

  const text = document.createElement('span');
  text.className = 'text';
  text.textContent = line.error ? `Could not transcribe: ${line.error}` : line.text || '(no speech)';

  row.append(time, who, text);
  return row;
}

const order = (a: TranscriptLine, b: TranscriptLine) =>
  a.sequence - b.sequence || (a.track === b.track ? 0 : a.track === 'mic' ? -1 : 1);

/** Shows all lines in order, replacing what was there */
export function showTranscript(
  container: HTMLElement,
  lines: TranscriptLine[],
  onSeek?: (seconds: number) => void,
): void {
  container.replaceChildren(...[...lines].sort(order).map((line) => transcriptLine(line, onSeek)));
}
