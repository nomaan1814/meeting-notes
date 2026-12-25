/** A reply from the chat model */
export const chatReply = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

export const goodNotes = (overrides: object = {}) => ({
  title: 'Mobile app launch',
  summary: 'The team agreed to launch both apps on Wednesday.',
  keyPoints: ['Android is almost ready'],
  decisions: [{ text: 'Launch on Wednesday', at: 1 }],
  actionItems: [{ task: 'Fix the payment bug', owner: 'Rahul', due: 'Thursday', at: 2 }],
  openQuestions: ['Should the price change?'],
  ...overrides,
});

/** A chat model that always gives good notes (or a given answer), and records what it was sent */
export function fakeChat(
  answer: () => Response | Promise<Response> = () => chatReply(JSON.stringify(goodNotes())),
) {
  const requests: Array<{ messages: Array<{ role: string; content: string }>; model: string }> = [];
  let running = 0;
  let maxRunning = 0;
  const fn = jest.fn(async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(init.body as string));
    running++;
    maxRunning = Math.max(maxRunning, running);
    try {
      await new Promise((r) => setTimeout(r, 5));
      return await answer();
    } finally {
      running--;
    }
  });
  return { fn, requests, maxRunning: () => maxRunning };
}

export const speechReply = (text: string): Response =>
  new Response(JSON.stringify({ text }), { status: 200 });

const WORDS =
  'we need to talk about the launch plan for the mobile application and the budget for marketing this quarter'.split(
    ' ',
  );

/** A sentence of about `count` words */
export const sentence = (count: number, seed = 0): string =>
  Array.from({ length: count }, (_, i) => WORDS[(i + seed) % WORDS.length]).join(' ');
