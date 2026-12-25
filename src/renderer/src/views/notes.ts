// Meeting screen: Notes, Transcript and Ask tabs
import type { ChatMessage, MeetingDetails } from '../../../shared/types';
import { bookmarkChip } from '../lib/bookmark';
import { $ } from '../lib/dom';
import { clock, dateText } from '../lib/format';
import { errorMessage } from '../lib/errors';
import { notesStatusText, notesToText, splitTimes, transcriptBanner } from '../lib/notes-text';
import { showTranscript } from '../lib/transcript';
import { show } from '../router';

const POLL_MS = 3000;
const SUGGESTIONS = ['What were the decisions?', 'What are my action items?', 'Give me a short summary'];

let openId: string | null = null;
let current: MeetingDetails | null = null;
let poll: ReturnType<typeof setTimeout> | null = null;
let chat: ChatMessage[] = []; // kept only while the meeting is open
let asking = false;

const player = () => $<HTMLAudioElement>('player');
const seek = (seconds: number) => {
  const audio = player();
  audio.currentTime = seconds;
  void audio.play();
};

function stopPolling(): void {
  if (poll) clearTimeout(poll);
  poll = null;
}

function isBusy(m: MeetingDetails): boolean {
  return m.aiNotesStatus === 'pending' || m.aiNotesStatus === 'generating' || m.transcriptStatus === 'transcribing';
}

async function refresh(): Promise<void> {
  const id = openId;
  if (!id) return;
  try {
    const details = await window.meetings.details(id);
    if (openId !== id) return; // another meeting was opened meanwhile
    render(details);
  } catch {
    // Backend not reachable right now: keep what is shown and try again
  }
  schedule();
}

function schedule(): void {
  stopPolling();
  if (openId && current && isBusy(current)) poll = setTimeout(() => void refresh(), POLL_MS);
}

function switchTab(tab: string): void {
  document.querySelectorAll<HTMLElement>('.tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.querySelectorAll<HTMLElement>('.tab-panel').forEach((p) => {
    p.hidden = p.id !== tab;
  });
}

function list(id: string, items: string[]): void {
  $(id).replaceChildren(
    ...items.map((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    }),
  );
}

function timeButton(seconds: number): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'time-link';
  b.textContent = clock(seconds);
  b.addEventListener('click', () => seek(seconds));
  return b;
}

function renderNotes(m: MeetingDetails): void {
  const status = notesStatusText(m, m.aiNotes !== null);
  $('ai-status').hidden = status === null;
  if (status) {
    $('ai-status-text').textContent = status.text;
    $('ai-spinner').hidden = !status.busy;
    const canRetry = !status.busy && m.transcriptStatus !== 'transcribing';
    $('ai-retry').hidden = !(canRetry && (m.aiNotesStatus === 'failed' || m.aiNotesStatus === 'skipped'));
  } else {
    $('ai-spinner').hidden = true;
    $('ai-retry').hidden = true;
  }

  const notes = m.aiNotes;
  $('ai-notes').hidden = !notes || m.aiNotesStatus === 'skipped';
  if (!notes) return;

  $('ai-summary').textContent = notes.summary;
  list('ai-points', notes.keyPoints);
  $('card-points').hidden = notes.keyPoints.length === 0;

  $('ai-decisions').replaceChildren(
    ...notes.decisions.map((d) => {
      const li = document.createElement('li');
      li.append(d.text);
      if (d.at !== null) li.append(' ', timeButton(d.at));
      return li;
    }),
  );
  $('card-decisions').hidden = notes.decisions.length === 0;

  $('ai-actions').replaceChildren(
    ...notes.actionItems.map((a) => {
      const row = document.createElement('div');
      row.className = 'action';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('aria-label', 'Done');
      box.addEventListener('change', () => row.classList.toggle('done', box.checked)); // only on screen
      const what = document.createElement('div');
      what.className = 'what';
      what.append(a.task);
      const meta = document.createElement('div');
      meta.className = 'meta';
      if (a.owner) meta.append(tag(a.owner));
      if (a.due) meta.append(tag(`by ${a.due}`));
      if (a.at !== null) meta.append(timeButton(a.at));
      if (meta.childNodes.length) what.append(meta);
      row.append(box, what);
      return row;
    }),
  );
  $('card-actions').hidden = notes.actionItems.length === 0;

  list('ai-questions', notes.openQuestions);
  $('card-questions').hidden = notes.openQuestions.length === 0;
}

function tag(text: string): HTMLElement {
  const span = document.createElement('span');
  span.className = 'tag';
  span.textContent = text;
  return span;
}

function renderTranscript(m: MeetingDetails): void {
  const banner = transcriptBanner(m, m.transcript);
  $('transcript-banner').hidden = banner.kind === 'none';
  $('transcript-banner-text').textContent = banner.message;
  $('transcribe-spinner').hidden = banner.kind !== 'running';
  $('transcribe-again').hidden = banner.kind === 'running' || banner.kind === 'none';
  $('transcribe-again').textContent = banner.kind === 'failed' ? 'Try again' : 'Transcribe again';

  const showBar = banner.kind === 'running' && !!m.transcribeTotal;
  $('transcribe-progress').hidden = !showBar;
  if (showBar) {
    const pct = Math.min(100, Math.round(((m.transcribeDone ?? 0) / (m.transcribeTotal ?? 1)) * 100));
    $('transcribe-bar').style.width = `${pct}%`;
  }
  showTranscript($('meeting-transcript'), m.transcript, seek);
  $('no-transcript').hidden = m.transcript.length > 0;
}

function render(m: MeetingDetails): void {
  const wasTitle = current?.title;
  current = m;
  const titleInput = $<HTMLInputElement>('meeting-title');
  // The title the AI wrote replaces "Untitled meeting", and only once: never while the user edits it
  if (document.activeElement !== titleInput && (wasTitle === undefined || wasTitle !== m.title)) {
    titleInput.value = m.title;
  }
  if (m.title === 'Untitled meeting' && m.aiNotes?.title.trim() && m.aiNotesStatus === 'ready') {
    const aiTitle = m.aiNotes.title.trim();
    titleInput.value = aiTitle;
    current = { ...m, title: aiTitle };
    void window.meetings.update(m.id, { title: aiTitle });
  }
  renderNotes(current);
  renderTranscript(current);
}

export async function openMeeting(id: string): Promise<void> {
  const meeting = await window.meetings.get(id);
  stopPolling();
  openId = id;
  current = null;
  chat = [];
  asking = false;
  $('chat').replaceChildren();
  renderSuggestions();

  $('no-meeting').hidden = true;
  $('meeting').hidden = false;
  $('meeting-date').textContent = dateText(meeting);
  $<HTMLTextAreaElement>('meeting-notes').value = meeting.notes;

  const audio = player();
  URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(new Blob([meeting.wav], { type: 'audio/wav' }));

  // Clicking a bookmark plays the audio from that moment
  $('meeting-bookmarks').replaceChildren(...meeting.bookmarks.map((time) => bookmarkChip(time, () => seek(time))));

  const { wav: _wav, ...details } = meeting;
  render(details);
  switchTab('tab-notes');
  show('notes');
  schedule();
}

// ---- Ask ----

function bubble(kind: 'user' | 'assistant' | 'error' | 'waiting', text: string): HTMLElement {
  const div = document.createElement('div');
  div.className = `bubble ${kind}`;
  if (kind === 'assistant') {
    for (const piece of splitTimes(text)) {
      if ('text' in piece) div.append(piece.text);
      else div.append(timeButton(piece.seconds));
    }
  } else {
    div.textContent = text;
  }
  return div;
}

function scrollChat(): void {
  const box = $('chat');
  box.scrollTop = box.scrollHeight;
}

function renderSuggestions(): void {
  $('suggestions').replaceChildren(
    ...(chat.length
      ? []
      : SUGGESTIONS.map((text) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'chip';
          b.textContent = text;
          b.addEventListener('click', () => void ask(text));
          return b;
        })),
  );
}

async function ask(question: string): Promise<void> {
  const id = openId;
  const text = question.trim();
  if (!id || !text || asking) return;
  asking = true;
  $<HTMLButtonElement>('ask-send').disabled = true;
  $<HTMLTextAreaElement>('ask-input').value = '';

  const chatBox = $('chat');
  chatBox.append(bubble('user', text));
  const waiting = bubble('waiting', 'Thinking…');
  chatBox.append(waiting);
  scrollChat();
  const history = chat.slice(-10);
  try {
    const answer = await window.meetings.ask(id, text, history);
    if (openId !== id) return;
    chat.push({ role: 'user', content: text }, { role: 'assistant', content: answer });
    waiting.replaceWith(bubble('assistant', answer));
  } catch (err) {
    if (openId !== id) return;
    const failed = bubble('error', errorMessage(err));
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', () => {
      failed.previousElementSibling?.remove(); // the question is sent again
      failed.remove();
      void ask(text);
    });
    failed.append(retry);
    waiting.replaceWith(failed);
  } finally {
    asking = false;
    $<HTMLButtonElement>('ask-send').disabled = false;
    renderSuggestions();
    scrollChat();
  }
}

// ---- Actions ----

async function run(action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (err) {
    alert(errorMessage(err));
    return;
  }
  await refresh();
}

// Title and notes save as you type
function save(): void {
  if (!openId) return;
  void window.meetings.update(openId, {
    title: $<HTMLInputElement>('meeting-title').value.trim() || 'Untitled meeting',
    notes: $<HTMLTextAreaElement>('meeting-notes').value,
  });
}

export function initNotes(): void {
  $('meeting-title').addEventListener('change', save);
  $('meeting-notes').addEventListener('change', save);

  document.querySelectorAll<HTMLElement>('.tab').forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.tab ?? 'tab-notes'));
  });

  $('ai-retry').addEventListener('click', () => {
    if (openId) void run(() => window.meetings.generateNotes(openId as string));
  });
  $('regen-notes').addEventListener('click', () => {
    if (!openId) return;
    if (!confirm('Write the notes again? The current notes will be replaced.')) return;
    void run(() => window.meetings.generateNotes(openId as string));
  });
  $('copy-notes').addEventListener('click', async () => {
    if (!current?.aiNotes) return;
    await navigator.clipboard.writeText(notesToText(current.title, current.aiNotes));
    const button = $('copy-notes');
    button.textContent = 'Copied';
    setTimeout(() => (button.textContent = 'Copy notes'), 1500);
  });

  $('transcribe-again').addEventListener('click', () => {
    if (!openId || !current) return;
    const hasText = transcriptBanner(current, current.transcript).hasText;
    if (
      hasText &&
      !confirm(
        'Transcribe the recording again? The current transcript will be replaced, and new notes will be written.',
      )
    ) {
      return;
    }
    void run(() => window.meetings.transcribeAgain(openId as string));
  });

  $('ask-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void ask($<HTMLTextAreaElement>('ask-input').value);
  });
  $('ask-input').addEventListener('keydown', (e) => {
    const key = e as KeyboardEvent;
    if (key.key === 'Enter' && !key.shiftKey) {
      key.preventDefault();
      void ask($<HTMLTextAreaElement>('ask-input').value);
    }
  });

  $('delete-meeting').addEventListener('click', async () => {
    if (!openId) return;
    try {
      await window.meetings.remove(openId); // goes to "Recently deleted" for 2 days
    } catch (err) {
      alert(errorMessage(err));
      return;
    }
    stopPolling();
    openId = null;
    current = null;
    player().pause();
    $('meeting').hidden = true;
    $('no-meeting').hidden = false;
    show('home');
  });
}
