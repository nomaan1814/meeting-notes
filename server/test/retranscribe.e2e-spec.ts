import { chatReply, fakeChat, goodNotes, sentence, speechReply } from './support/ai';
import {
  bearer,
  describeWithDatabase,
  sampleMeeting,
  signup,
  startApp,
  upload,
  windowsWav,
  type Account,
  type TestApp,
} from './support/database';

const errorLine = (sequence: number) => ({
  sequence,
  track: 'mic',
  startSeconds: sequence * 30,
  text: '',
  error: 'Could not reach the transcription server.',
});
const status = (n: number) => new Response('', { status: n });

describeWithDatabase('Transcribe again', () => {
  let t: TestApp;
  let ana: Account;
  let ben: Account;
  let chat: ReturnType<typeof fakeChat>;
  let groq: jest.Mock;
  let running = 0;
  let maxRunning = 0;

  /** Both providers go through here, so we can see that only one request runs at a time */
  const tracked = async (reply: () => Response | Promise<Response>) => {
    running++;
    maxRunning = Math.max(maxRunning, running);
    try {
      await new Promise((r) => setTimeout(r, 5));
      return await reply();
    } finally {
      running--;
    }
  };

  const worker = async () =>
    (await import('../src/features/notes/job-runner.service.js')).JobRunner;
  const tick = async () => t.app.get(await worker()).tick();
  const db = async () => (await import('typeorm')).DataSource;
  const sql = async (query: string, params: unknown[] = []) =>
    t.app.get(await db()).query(query, params);
  const get = async (account: Account, id: string) => {
    const res = await fetch(`${t.url}/meetings/${id}`, { headers: bearer(account) });
    return { status: res.status, body: res.status === 200 ? await res.json() : null };
  };
  const post = (account: Account, path: string) =>
    fetch(`${t.url}${path}`, { method: 'POST', headers: bearer(account) });
  async function save(windows: boolean[], transcript: object[] = [errorLine(0), errorLine(1)]) {
    const res = await upload(t.url, ana, sampleMeeting({ transcript }), windowsWav(windows));
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  }

  beforeAll(async () => {
    chat = fakeChat(() => chatReply(JSON.stringify(goodNotes())));
    groq = jest.fn();
    t = await startApp(
      {},
      {
        chatFetch: jest.fn((url: string, init: RequestInit) => tracked(() => chat.fn(url, init))),
        groqFetch: (url: string, init: RequestInit) => tracked(() => groq(url, init)),
      },
    );
    ana = await signup(t.url, 'ana@example.com');
    ben = await signup(t.url, 'ben@example.com');
  });
  afterAll(() => t.close());

  beforeEach(async () => {
    await sql(
      `UPDATE meetings SET "transcriptStatus" = 'ready', "aiNotesStatus" = 'ready' WHERE "transcriptStatus" = 'transcribing' OR "aiNotesStatus" IN ('pending', 'generating')`,
    );
    groq.mockReset();
    groq.mockImplementation(async () => speechReply(sentence(25)));
    chat.fn.mockClear();
    maxRunning = 0;
  });

  it('AC-21: starts with 202, and refuses with 409 while running and 404 for other users or the trash', async () => {
    const id = await save([true]);
    expect((await post(ben, `/meetings/${id}/transcribe`)).status).toBe(404);

    const started = await post(ana, `/meetings/${id}/transcribe`);
    expect(started.status).toBe(202);
    expect((await get(ana, id)).body.transcriptStatus).toBe('transcribing');
    expect((await post(ana, `/meetings/${id}/transcribe`)).status).toBe(409);
    await tick();

    const trashed = await save([true]);
    await fetch(`${t.url}/meetings/${trashed}`, { method: 'DELETE', headers: bearer(ana) });
    expect((await post(ana, `/meetings/${trashed}/transcribe`)).status).toBe(404);
  });

  it('AC-22, AC-23: parts without speech are not sent; the old lines are replaced by "mixed" lines with the right times', async () => {
    const id = await save([true, false, true]);
    expect((await get(ana, id)).body.transcriptStatus).toBe('missing');

    await post(ana, `/meetings/${id}/transcribe`);
    await tick();

    expect(groq).toHaveBeenCalledTimes(2); // the silent middle part was skipped
    const { body } = await get(ana, id);
    expect(body.transcriptStatus).toBe('ready');
    expect(
      body.transcript.map((l: { track: string; startSeconds: number; sequence: number }) => [
        l.track,
        l.startSeconds,
        l.sequence,
      ]),
    ).toEqual([
      ['mixed', 0, 0],
      ['mixed', 60, 2],
    ]);
    expect(body.transcript.every((l: { error?: string }) => !l.error)).toBe(true);
  });

  it('AC-23: when nothing was said, the status is "missing"', async () => {
    const id = await save([false, false]);
    await post(ana, `/meetings/${id}/transcribe`);
    await tick();
    expect(groq).not.toHaveBeenCalled();
    expect((await get(ana, id)).body).toMatchObject({
      transcriptStatus: 'missing',
      transcript: [],
    });

    const quiet = await save([true]);
    groq.mockImplementation(async () => speechReply('  '));
    await post(ana, `/meetings/${quiet}/transcribe`);
    await tick();
    expect((await get(ana, quiet)).body.transcriptStatus).toBe('missing');
  });

  it('AC-24: a part that hits the limit is tried again after the wait', async () => {
    const id = await save([true]);
    groq.mockReset();
    groq
      .mockResolvedValueOnce(status(429))
      .mockResolvedValueOnce(status(429))
      .mockResolvedValue(speechReply(sentence(25)));
    await post(ana, `/meetings/${id}/transcribe`);
    await tick();
    expect(groq).toHaveBeenCalledTimes(3);
    expect((await get(ana, id)).body.transcriptStatus).toBe('ready');
  });

  it('AC-24: when a part never works the run fails and the old lines stay', async () => {
    const id = await save(
      [true, true],
      [{ sequence: 0, track: 'mic', startSeconds: 0, text: 'a good old line about the plan' }],
    );
    groq.mockReset();
    groq.mockResolvedValueOnce(speechReply(sentence(20))).mockResolvedValue(status(429));
    await post(ana, `/meetings/${id}/transcribe`);
    await tick();

    expect(groq).toHaveBeenCalledTimes(1 + 6); // the first part, then the second part with 5 retries
    const { body } = await get(ana, id);
    expect(body.transcriptStatus).toBe('failed');
    expect(body.transcript).toHaveLength(1);
    expect(body.transcript[0].text).toBe('a good old line about the plan');

    // and the user can try again
    groq.mockReset();
    groq.mockImplementation(async () => speechReply(sentence(25)));
    expect((await post(ana, `/meetings/${id}/transcribe`)).status).toBe(202);
    await tick();
    expect((await get(ana, id)).body.transcriptStatus).toBe('ready');
  });

  it('AC-25: shows how many parts are done while it runs', async () => {
    const id = await save([true, true, true]);
    const seen: Array<{ done: number; total: number; shown: unknown }> = [];
    groq.mockReset();
    groq.mockImplementation(async () => {
      const [row] = await sql(
        'SELECT "transcribeDone" AS done, "transcribeTotal" AS total FROM meetings WHERE id = $1',
        [id],
      );
      seen.push({
        done: row.done,
        total: row.total,
        shown: (await get(ana, id)).body.transcribeDone,
      });
      return speechReply(sentence(25));
    });
    await post(ana, `/meetings/${id}/transcribe`);
    await tick();
    expect(seen.map((s) => [s.done, s.total])).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
    ]);
    expect(seen.map((s) => s.shown)).toEqual([0, 1, 2]);
  });

  it('AC-26, AC-29: the notes are written afterwards, and only one request runs at a time', async () => {
    const id = await save([true, true]);
    await save([true], [{ sequence: 0, track: 'mic', startSeconds: 0, text: sentence(30) }]); // another meeting waiting for notes
    await post(ana, `/meetings/${id}/transcribe`);
    await tick();

    expect((await get(ana, id)).body).toMatchObject({
      transcriptStatus: 'ready',
      aiNotesStatus: 'ready',
    });
    expect(chat.fn).toHaveBeenCalledTimes(2); // one for each meeting
    expect(maxRunning).toBe(1);
    const notesRequest = chat.requests.find((r) => r.messages[1].content.includes(sentence(25)));
    expect(notesRequest?.messages[1].content).toContain('Recording:'); // written from the new transcript
  });

  it('AC-27: a meeting moved to the trash while running is left as it was', async () => {
    const id = await save([true, true, true]);
    groq.mockReset();
    groq.mockImplementationOnce(async () => {
      await fetch(`${t.url}/meetings/${id}`, { method: 'DELETE', headers: bearer(ana) });
      return speechReply(sentence(25));
    });
    await post(ana, `/meetings/${id}/transcribe`);
    await tick();

    expect(groq).toHaveBeenCalledTimes(1);
    const [row] = await sql('SELECT "transcriptStatus" AS status FROM meetings WHERE id = $1', [
      id,
    ]);
    expect(row.status).toBe('missing');
    const lines = await sql('SELECT error FROM transcript_lines WHERE "meetingId" = $1', [id]);
    expect(lines.every((l: { error: string | null }) => l.error)).toBe(true); // the old lines are still there
  });

  it('AC-28: a run that a restart interrupted starts again', async () => {
    const id = await save([true]);
    await sql(
      `UPDATE meetings SET "transcriptStatus" = 'transcribing', "transcribeDone" = 3, "transcribeTotal" = 9 WHERE id = $1`,
      [id],
    );
    await tick();
    expect(groq).toHaveBeenCalledTimes(1);
    expect((await get(ana, id)).body.transcriptStatus).toBe('ready');
  });

  it('never logs or returns text from the provider when a part fails', async () => {
    const id = await save([true]);
    groq.mockReset();
    groq.mockResolvedValue(new Response('SECRET provider detail', { status: 500 }));
    await post(ana, `/meetings/${id}/transcribe`);
    await tick();
    expect(JSON.stringify((await get(ana, id)).body)).not.toContain('SECRET');
  });
});
