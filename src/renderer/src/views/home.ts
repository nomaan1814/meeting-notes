// Home screen: list and search of saved meetings
import type { Meeting } from '../../../shared/types';
import { $ } from '../lib/dom';
import { dateText } from '../lib/format';
import { onShow } from '../router';
import { openMeeting } from './notes';

let allMeetings: Meeting[] = [];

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

function render(): void {
  const query = $<HTMLInputElement>('search').value.toLowerCase();
  const found = allMeetings.filter((m) => `${m.title} ${m.notes} ${m.transcript.map((l) => l.text).join(' ')}`.toLowerCase().includes(query));
  $('list').replaceChildren(...found.map(meetingRow));

  if (!found.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = query ? 'No meetings match your search.' : 'No meetings yet. Record your first one.';
    $('list').append(empty);
  }
}

export function initHome(): void {
  $('search').addEventListener('input', render);
  onShow('home', async () => {
    allMeetings = await window.meetings.list();
    render();
  });
}
