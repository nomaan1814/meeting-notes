// Meeting notes screen
import { bookmarkChip } from '../lib/bookmark';
import { $ } from '../lib/dom';
import { dateText } from '../lib/format';
import { showTranscript } from '../lib/transcript';
import { errorMessage } from '../lib/errors';
import { show } from '../router';

let openId: string | null = null;

export async function openMeeting(id: string): Promise<void> {
  const meeting = await window.meetings.get(id);
  const player = $<HTMLAudioElement>('player');
  openId = id;

  $('no-meeting').hidden = true;
  $('meeting').hidden = false;
  $<HTMLInputElement>('meeting-title').value = meeting.title;
  $('meeting-date').textContent = dateText(meeting);
  $<HTMLTextAreaElement>('meeting-notes').value = meeting.notes;

  URL.revokeObjectURL(player.src);
  player.src = URL.createObjectURL(new Blob([meeting.wav], { type: 'audio/wav' }));

  // Clicking a bookmark plays the audio from that moment
  $('meeting-bookmarks').replaceChildren(
    ...meeting.bookmarks.map((time) =>
      bookmarkChip(time, () => {
        player.currentTime = time;
        player.play();
      })
    )
  );
  const seek = (seconds: number) => {
    player.currentTime = seconds;
    player.play();
  };
  showTranscript($('meeting-transcript'), meeting.transcript, seek);
  $('no-transcript').hidden = meeting.transcript.length > 0;
  show('notes');
}

// Title and notes save as you type
function save(): void {
  if (!openId) return;
  window.meetings.update(openId, {
    title: $<HTMLInputElement>('meeting-title').value.trim() || 'Untitled meeting',
    notes: $<HTMLTextAreaElement>('meeting-notes').value,
  });
}

export function initNotes(): void {
  $('meeting-title').addEventListener('change', save);
  $('meeting-notes').addEventListener('change', save);
  $('delete-meeting').addEventListener('click', async () => {
    if (!openId) return;
    try {
      await window.meetings.remove(openId); // goes to "Recently deleted" for 2 days
    } catch (err) {
      alert(errorMessage(err));
      return;
    }
    openId = null;
    $<HTMLAudioElement>('player').pause();
    $('meeting').hidden = true;
    $('no-meeting').hidden = false;
    show('home');
  });
}
