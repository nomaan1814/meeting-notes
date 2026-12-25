// Recently deleted: restore or delete for good
import type { Meeting } from '../../../shared/types';
import { $ } from '../lib/dom';
import { errorMessage } from '../lib/errors';
import { timeLeft } from '../lib/format';
import { onShow } from '../router';

async function run(action: () => Promise<void>): Promise<void> {
  $('trash-error').textContent = '';
  try {
    await action();
  } catch (err) {
    $('trash-error').textContent = errorMessage(err);
  }
  await load();
}

function button(label: string, onClick: () => void, danger = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  if (danger) b.className = 'danger';
  b.addEventListener('click', onClick);
  return b;
}

function row(meeting: Meeting): HTMLElement {
  const element = document.createElement('div');
  element.className = 'trash-row';

  const text = document.createElement('span');
  const note = document.createElement('small');
  text.textContent = meeting.title;
  note.textContent = timeLeft(meeting.purgeAt);
  text.append(note);

  const actions = document.createElement('div');
  actions.className = 'row-actions';
  actions.append(
    button('Restore', () => run(() => window.meetings.restore(meeting.id))),
    button(
      'Delete forever',
      () => {
        if (confirm(`Delete "${meeting.title}" forever? The recording and transcript cannot be recovered, and any copy on this computer is removed too.`)) {
          void run(() => window.meetings.deleteForever(meeting.id));
        }
      },
      true,
    ),
  );
  element.append(text, actions);
  return element;
}

async function load(): Promise<void> {
  let meetings: Meeting[] = [];
  try {
    meetings = await window.meetings.trash();
  } catch (err) {
    $('trash-error').textContent = errorMessage(err);
  }
  $<HTMLButtonElement>('empty-trash').disabled = meetings.length === 0;
  $('trash-list').replaceChildren(...meetings.map(row));
  if (!meetings.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Nothing here.';
    $('trash-list').append(empty);
  }
}

export function initTrash(): void {
  $('empty-trash').addEventListener('click', () => {
    if (confirm('Delete everything in the trash forever? This cannot be undone.')) {
      void run(() => window.meetings.emptyTrash());
    }
  });
  onShow('trash', () => {
    $('trash-error').textContent = '';
    void load();
  });
}
