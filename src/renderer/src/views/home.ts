// Home screen: list and search of saved meetings
import type { Meeting } from '../../../shared/types';
import { $ } from '../lib/dom';
import { errorMessage } from '../lib/errors';
import { dateText } from '../lib/format';
import { onShow } from '../router';
import { openMeeting } from './notes';

function meetingRow(meeting: Meeting): HTMLButtonElement {
  const row = document.createElement('button');
  row.className = 'row';
  const text = document.createElement('span');
  const date = document.createElement('small');
  text.textContent = meeting.title;
  date.textContent = dateText(meeting);
  text.append(date);
  row.append(text);
  row.addEventListener('click', () => openMeeting(meeting.id));
  return row;
}

let latest = 0;

/** Loads the list from the backend. Only the newest request may change the screen. */
async function load(): Promise<void> {
  const query = $<HTMLInputElement>('search').value.trim();
  const request = ++latest;
  let found: Meeting[];
  try {
    found = await window.meetings.list(query);
  } catch (err) {
    if (request !== latest) return;
    const message = document.createElement('p');
    message.className = 'error';
    message.textContent = errorMessage(err);
    $('list').replaceChildren(message);
    return;
  }
  if (request !== latest) return;

  $('list').replaceChildren(...found.map(meetingRow));
  if (!found.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = query ? 'No meetings match your search.' : 'No meetings yet. Record your first one.';
    $('list').append(empty);
  }
}

export function initHome(): void {
  let timer: number | undefined;
  $('search').addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(load, 250); // wait until typing pauses
  });
  onShow('home', load);
}
