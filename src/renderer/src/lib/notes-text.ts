import type { AiNotes, Meeting, TranscriptLine } from '../../../shared/types';
import { clock } from './format';

/** The notes as plain text, for pasting somewhere else */
export function notesToText(title: string, notes: AiNotes): string {
  const at = (seconds: number | null) => (seconds === null ? '' : ` [${clock(seconds)}]`);
  const out: string[] = [title, '', 'SUMMARY', notes.summary];
  if (notes.keyPoints.length) out.push('', 'KEY POINTS', ...notes.keyPoints.map((p) => `- ${p}`));
  if (notes.decisions.length) out.push('', 'DECISIONS', ...notes.decisions.map((d) => `- ${d.text}${at(d.at)}`));
  if (notes.actionItems.length) {
    out.push(
      '',
      'ACTION ITEMS',
      ...notes.actionItems.map((a) => {
        const who = a.owner ? ` (${a.owner}${a.due ? `, by ${a.due}` : ''})` : a.due ? ` (by ${a.due})` : '';
        return `- ${a.task}${who}${at(a.at)}`;
      }),
    );
  }
  if (notes.openQuestions.length) out.push('', 'OPEN QUESTIONS', ...notes.openQuestions.map((q) => `- ${q}`));
  return out.join('\n');
}

export type Piece = { text: string } | { seconds: number; label: string };

/** Cuts an answer into plain text and times like [03:30], so the times can be links */
export function splitTimes(text: string): Piece[] {
  const pieces: Piece[] = [];
  let last = 0;
  for (const match of text.matchAll(/\[(\d{1,3}):([0-5]\d)\]/g)) {
    if (match.index > last) pieces.push({ text: text.slice(last, match.index) });
    pieces.push({ seconds: Number(match[1]) * 60 + Number(match[2]), label: `${match[1]}:${match[2]}` });
    last = match.index + match[0].length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last) });
  return pieces;
}

export interface Banner {
  kind: 'none' | 'offer' | 'running' | 'failed';
  message: string;
  /** Whether some lines already have text (the button must warn that they are replaced) */
  hasText: boolean;
}

/** What the transcript tab says about the transcript, and whether to offer "Transcribe again" */
export function transcriptBanner(
  meeting: Pick<Meeting, 'transcriptStatus' | 'transcribeDone' | 'transcribeTotal'>,
  transcript: TranscriptLine[],
): Banner {
  const hasText = transcript.some((l) => !l.error && l.text.trim() !== '');
  const hasErrors = transcript.some((l) => l.error);
  switch (meeting.transcriptStatus) {
    case 'transcribing': {
      const total = meeting.transcribeTotal;
      const progress = total ? ` ${meeting.transcribeDone ?? 0} of ${total} parts` : '';
      return { kind: 'running', message: `Transcribing the recording…${progress}`, hasText };
    }
    case 'failed':
      return {
        kind: 'failed',
        message: 'The recording could not be transcribed. The old transcript is unchanged.',
        hasText,
      };
    case 'missing':
      return { kind: 'offer', message: 'This meeting has no transcript.', hasText };
    default:
      return hasErrors
        ? { kind: 'offer', message: 'Some parts could not be transcribed.', hasText }
        : { kind: 'none', message: '', hasText };
  }
}

/** What the notes tab says while there are no notes (or null when it should show the notes) */
export function notesStatusText(
  meeting: Pick<Meeting, 'aiNotesStatus' | 'transcriptStatus'>,
  hasNotes: boolean,
): { text: string; busy: boolean } | null {
  if (meeting.transcriptStatus === 'transcribing') {
    return { text: 'Notes will be written after the transcript is ready.', busy: true };
  }
  switch (meeting.aiNotesStatus) {
    case 'pending':
    case 'generating':
      return { text: 'Writing notes…', busy: true };
    case 'skipped':
      return { text: 'Not enough speech to write notes.', busy: false };
    case 'failed':
      return { text: 'The notes could not be written.', busy: false };
    default:
      return hasNotes ? null : { text: 'No notes yet.', busy: false };
  }
}
