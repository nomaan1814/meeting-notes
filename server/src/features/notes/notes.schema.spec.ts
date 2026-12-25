import { parseNotes } from './notes.schema';

const valid = {
  title: 'Launch planning',
  summary: 'The team agreed to launch on Wednesday.',
  keyPoints: ['Android is almost ready', 'iOS review takes days'],
  decisions: [{ text: 'Launch on the 14th', at: 90 }],
  actionItems: [{ task: 'Fix the payment bug', owner: 'Rahul', due: 'Thursday', at: 150 }],
  openQuestions: ['Should the price change?'],
};

describe('parseNotes', () => {
  it('AC-4: accepts notes in the right format', () => {
    expect(parseNotes(valid, 300)).toEqual(valid);
  });

  it('AC-5: refuses what is not usable', () => {
    expect(parseNotes(null, 300)).toBeNull();
    expect(parseNotes('text', 300)).toBeNull();
    expect(parseNotes([], 300)).toBeNull();
    expect(parseNotes({ ...valid, summary: '  ' }, 300)).toBeNull();
    expect(parseNotes({ title: 'x' }, 300)).toBeNull();
  });

  it('AC-12: a time outside the meeting becomes null', () => {
    const notes = parseNotes(
      {
        ...valid,
        decisions: [
          { text: 'a', at: 99999 },
          { text: 'b', at: -3 },
          { text: 'c', at: '120' },
          { text: 'd', at: 'soon' },
        ],
        actionItems: [{ task: 'x', owner: null, due: null, at: 301 }],
      },
      300,
    );
    expect(notes?.decisions.map((d) => d.at)).toEqual([null, null, 120, null]);
    expect(notes?.actionItems[0].at).toBeNull();
  });

  it('fills in what is missing and drops what is empty', () => {
    const notes = parseNotes(
      {
        summary: 'Short.',
        keyPoints: ['ok', '', 5, null],
        decisions: ['Plain text decision', { at: 5 }],
        actionItems: ['Do it', { task: ' ', owner: 'x' }],
      },
      60,
    );
    expect(notes).toEqual({
      title: '',
      summary: 'Short.',
      keyPoints: ['ok'],
      decisions: [{ text: 'Plain text decision', at: null }],
      actionItems: [{ task: 'Do it', owner: null, due: null, at: null }],
      openQuestions: [],
    });
  });

  it('limits the size of everything', () => {
    const notes = parseNotes(
      { summary: 'x'.repeat(5000), keyPoints: Array.from({ length: 100 }, (_, i) => `p${i}`) },
      60,
    );
    expect(notes?.summary).toHaveLength(2000);
    expect(notes?.keyPoints).toHaveLength(20);
  });
});
