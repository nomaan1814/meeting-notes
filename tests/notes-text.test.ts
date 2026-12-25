import { describe, expect, it } from 'vitest';
import type { AiNotes } from '../src/shared/types';
import { notesStatusText, notesToText, splitTimes, transcriptBanner } from '../src/renderer/src/lib/notes-text';

const notes: AiNotes = {
  title: 'Launch',
  summary: 'We launch Wednesday.',
  keyPoints: ['Android ready'],
  decisions: [{ text: 'Launch Wednesday', at: 90 }],
  actionItems: [
    { task: 'Fix bug', owner: 'Rahul', due: 'Thursday', at: 150 },
    { task: 'Call vendor', owner: null, due: 'Friday', at: null },
    { task: 'Write docs', owner: null, due: null, at: null },
  ],
  openQuestions: ['Price?'],
};

describe('notesToText', () => {
  it('writes every section, with times and owners', () => {
    const text = notesToText('Launch call', notes);
    expect(text).toContain('Launch call\n\nSUMMARY\nWe launch Wednesday.');
    expect(text).toContain('- Launch Wednesday [01:30]');
    expect(text).toContain('- Fix bug (Rahul, by Thursday) [02:30]');
    expect(text).toContain('- Call vendor (by Friday)');
    expect(text).toContain('- Write docs\n');
    expect(text).toContain('OPEN QUESTIONS\n- Price?');
  });

  it('leaves out empty sections', () => {
    const text = notesToText('t', { ...notes, keyPoints: [], decisions: [], openQuestions: [] });
    expect(text).not.toContain('KEY POINTS');
    expect(text).not.toContain('DECISIONS');
    expect(text).not.toContain('OPEN QUESTIONS');
  });
});

describe('splitTimes', () => {
  it('turns [mm:ss] into times and keeps the other text', () => {
    expect(splitTimes('Said at [03:30] and [12:05].')).toEqual([
      { text: 'Said at ' },
      { seconds: 210, label: '03:30' },
      { text: ' and ' },
      { seconds: 725, label: '12:05' },
      { text: '.' },
    ]);
  });

  it('leaves text without times, and things that are not times, alone', () => {
    expect(splitTimes('no times [1:99] [abc]')).toEqual([{ text: 'no times [1:99] [abc]' }]);
    expect(splitTimes('')).toEqual([]);
  });
});

const line = (text: string, error?: string) => ({ sequence: 0, track: 'mic' as const, startSeconds: 0, text, error });

describe('transcriptBanner', () => {
  it('offers to transcribe when there is no transcript', () => {
    expect(transcriptBanner({ transcriptStatus: 'missing' }, [])).toMatchObject({ kind: 'offer', hasText: false });
  });
  it('shows progress while running', () => {
    expect(
      transcriptBanner({ transcriptStatus: 'transcribing', transcribeDone: 12, transcribeTotal: 58 }, []).message,
    ).toBe('Transcribing the recording… 12 of 58 parts');
  });
  it('offers again when some parts failed, and warns that text exists', () => {
    expect(transcriptBanner({ transcriptStatus: 'ready' }, [line('hello'), line('', 'x')])).toMatchObject({
      kind: 'offer',
      hasText: true,
    });
  });
  it('says nothing when all is well, and reports a failed run', () => {
    expect(transcriptBanner({ transcriptStatus: 'ready' }, [line('hello')]).kind).toBe('none');
    expect(transcriptBanner({ transcriptStatus: 'failed' }, [line('hello')]).kind).toBe('failed');
  });
});

describe('notesStatusText', () => {
  it('says what is going on', () => {
    expect(notesStatusText({ aiNotesStatus: 'pending', transcriptStatus: 'ready' }, false)).toEqual({
      text: 'Writing notes…',
      busy: true,
    });
    expect(notesStatusText({ aiNotesStatus: 'ready', transcriptStatus: 'transcribing' }, true)?.busy).toBe(true);
    expect(notesStatusText({ aiNotesStatus: 'failed', transcriptStatus: 'ready' }, false)?.busy).toBe(false);
    expect(notesStatusText({ aiNotesStatus: 'skipped', transcriptStatus: 'ready' }, false)?.text).toMatch(
      /enough speech/,
    );
  });
  it('shows nothing when the notes are ready', () => {
    expect(notesStatusText({ aiNotesStatus: 'ready', transcriptStatus: 'ready' }, true)).toBeNull();
  });
});
