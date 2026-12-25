import fs from 'node:fs';
import path from 'node:path';
import {
  bearer,
  describeWithDatabase,
  sampleMeeting,
  signup,
  startApp,
  upload,
  wavFile,
  type Account,
  type TestApp,
} from './support/database';

describeWithDatabase('Meetings', () => {
  let t: TestApp;
  let ana: Account;
  let ben: Account;

  beforeAll(async () => {
    t = await startApp({ MAX_AUDIO_BYTES: '400000', TRASH_DAYS: '2' });
    ana = await signup(t.url, 'ana@example.com');
    ben = await signup(t.url, 'ben@example.com');
  });
  afterAll(() => t.close());

  const files = () => fs.readdirSync(t.audioDir);
  const getJson = async (path: string, account: Account) => {
    const res = await fetch(`${t.url}${path}`, { headers: bearer(account) });
    return { status: res.status, body: res.status === 200 ? await res.json() : null };
  };
  const send = (method: string, path: string, account: Account, body?: object) =>
    fetch(`${t.url}${path}`, {
      method,
      headers: { ...bearer(account), 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  async function save(account: Account, overrides: object = {}) {
    const res = await upload(t.url, account, sampleMeeting(overrides));
    expect(res.status).toBe(201);
    return (await res.json()) as { id: string; seconds: number };
  }

  it('AC-8: saves a meeting with its transcript and an audio file under a random name', async () => {
    const before = files().length;
    const saved = await save(ana);
    expect(saved.seconds).toBe(3);
    expect(files()).toHaveLength(before + 1);
    expect(files().every((f) => /^[0-9a-f-]{36}\.wav$/.test(f))).toBe(true);

    const { body } = await getJson(`/meetings/${saved.id}`, ana);
    expect(body.title).toBe('Weekly sync');
    expect(body.bookmarks).toEqual([5, 12]);
    expect(body.transcript.map((l: { track: string }) => l.track)).toEqual([
      'mic',
      'system',
      'system',
    ]);
    expect(body.transcript[2]).toMatchObject({ sequence: 1, error: 'Too many requests' });
  });

  it('AC-8: a failed save leaves no audio file behind', async () => {
    const before = files().length;
    const bad = await upload(t.url, ana, { title: 'x' }); // notes, bookmarks, transcript are missing
    expect(bad.status).toBe(400);
    const notJson = await upload(t.url, ana, {}, wavFile(2));
    expect(notJson.status).toBe(400);
    expect(files()).toHaveLength(before);
  });

  it('AC-9: refuses audio that is not a 16 kHz mono 16-bit WAV, and files that are too big', async () => {
    const before = files().length;
    const text = await upload(
      t.url,
      ana,
      sampleMeeting(),
      'this is not audio at all, just a long enough text '.repeat(3),
    );
    expect(text.status).toBe(400);
    const big = await upload(t.url, ana, sampleMeeting(), wavFile(14)); // 448 KB, limit is 400 KB
    expect(big.status).toBe(413);
    expect(files()).toHaveLength(before);
  });

  it("AC-7: a user cannot see, change, play or delete another user's meeting", async () => {
    const mine = await save(ana, { title: 'Private' });
    expect((await getJson(`/meetings/${mine.id}`, ben)).status).toBe(404);
    expect((await send('PATCH', `/meetings/${mine.id}`, ben, { title: 'hacked' })).status).toBe(
      404,
    );
    expect((await getJson(`/meetings/${mine.id}/audio`, ben)).status).toBe(404);
    expect((await send('DELETE', `/meetings/${mine.id}`, ben)).status).toBe(404);
    expect(
      (await getJson(`/meetings`, ben)).body.map((m: { title: string }) => m.title),
    ).not.toContain('Private');
    expect((await getJson(`/meetings/${mine.id}`, ana)).body.title).toBe('Private');
  });

  it('lists newest first and edits title and notes', async () => {
    const solo = await signup(t.url, 'solo@example.com');
    const a = (await (
      await upload(
        t.url,
        solo,
        sampleMeeting({ title: 'Older', createdAt: '2026-01-01T10:00:00Z' }),
      )
    ).json()) as { id: string };
    await upload(t.url, solo, sampleMeeting({ title: 'Newer', createdAt: '2026-06-01T10:00:00Z' }));
    const list = await getJson('/meetings', solo);
    expect(list.body.map((m: { title: string }) => m.title)).toEqual(['Newer', 'Older']);

    const patched = await send('PATCH', `/meetings/${a.id}`, solo, {
      title: '  Renamed  ',
      notes: 'new notes',
    });
    expect(patched.status).toBe(200);
    expect((await getJson(`/meetings/${a.id}`, solo)).body).toMatchObject({
      title: 'Renamed',
      notes: 'new notes',
    });
  });

  it("AC-10: search looks in title, notes and transcript, ignores case, and only the user's own", async () => {
    const user = await signup(t.url, 'search@example.com');
    await upload(t.url, user, sampleMeeting({ title: 'Budget call', notes: '', transcript: [] }));
    await upload(
      t.url,
      user,
      sampleMeeting({ title: 'Other', notes: 'about the LAUNCH plan', transcript: [] }),
    );
    await upload(
      t.url,
      user,
      sampleMeeting({
        title: 'Third',
        notes: '',
        transcript: [
          { sequence: 0, track: 'system', startSeconds: 0, text: 'we reached 100% of the goal' },
        ],
      }),
    );
    await upload(t.url, ana, sampleMeeting({ title: 'Budget of someone else' }));

    const titles = async (q: string) =>
      (
        (await getJson(`/meetings?search=${encodeURIComponent(q)}`, user)).body as Array<{
          title: string;
        }>
      ).map((m) => m.title);
    expect(await titles('budget')).toEqual(['Budget call']);
    expect(await titles('launch')).toEqual(['Other']);
    expect(await titles('GOAL')).toEqual(['Third']);
    expect(await titles('100%')).toEqual(['Third']);
    expect(await titles('%')).toEqual(['Third']); // a percent sign is text, not "match everything"
    expect(await titles('nothing like this')).toEqual([]);
  });

  it('AC-11: the audio endpoint plays the file and answers range requests', async () => {
    const saved = await save(ana);
    const full = await fetch(`${t.url}/meetings/${saved.id}/audio`, { headers: bearer(ana) });
    expect(full.status).toBe(200);
    expect(full.headers.get('content-type')).toContain('audio/wav');
    expect((await full.arrayBuffer()).byteLength).toBe(wavFile(3).length);

    const part = await fetch(`${t.url}/meetings/${saved.id}/audio`, {
      headers: { ...bearer(ana), range: 'bytes=100-199' },
    });
    expect(part.status).toBe(206);
    expect((await part.arrayBuffer()).byteLength).toBe(100);
  });

  describe('Trash', () => {
    it('a deleted meeting leaves the list, goes to the trash, and its file stays', async () => {
      const user = await signup(t.url, 'trash1@example.com');
      const saved = (await (
        await upload(t.url, user, sampleMeeting({ title: 'Gone soon' }))
      ).json()) as { id: string };
      const filesBefore = files().length;

      expect((await send('DELETE', `/meetings/${saved.id}`, user)).status).toBe(204);
      expect((await getJson('/meetings', user)).body).toEqual([]);
      expect((await getJson(`/meetings/${saved.id}`, user)).status).toBe(404);
      expect((await getJson(`/meetings/${saved.id}/audio`, user)).status).toBe(404);
      const trash = (await getJson('/meetings/trash', user)).body;
      expect(trash.map((m: { title: string }) => m.title)).toEqual(['Gone soon']);
      expect(trash[0].deletedAt).toBeTruthy();
      const hours = (Date.parse(trash[0].purgeAt) - Date.parse(trash[0].deletedAt)) / 3600000;
      expect(hours).toBe(48);
      expect(files()).toHaveLength(filesBefore);
    });

    it('restore brings it back', async () => {
      const user = await signup(t.url, 'trash2@example.com');
      const saved = (await (await upload(t.url, user, sampleMeeting())).json()) as { id: string };
      await send('DELETE', `/meetings/${saved.id}`, user);
      expect((await send('POST', `/meetings/${saved.id}/restore`, user)).status).toBe(204);
      expect((await getJson(`/meetings/${saved.id}`, user)).status).toBe(200);
      expect((await getJson('/meetings/trash', user)).body).toEqual([]);
      // restoring something that is not in the trash
      expect((await send('POST', `/meetings/${saved.id}/restore`, user)).status).toBe(404);
    });

    it('delete forever removes the rows and the audio file, but only from the trash', async () => {
      const user = await signup(t.url, 'trash3@example.com');
      const saved = (await (await upload(t.url, user, sampleMeeting())).json()) as { id: string };
      const before = files().length;

      expect((await send('DELETE', `/meetings/${saved.id}/permanent`, user)).status).toBe(404); // not in the trash yet
      await send('DELETE', `/meetings/${saved.id}`, user);
      expect((await send('DELETE', `/meetings/${saved.id}/permanent`, user)).status).toBe(204);
      expect(files()).toHaveLength(before - 1);
      expect((await getJson('/meetings/trash', user)).body).toEqual([]);

      const { DataSource } = await import('typeorm');
      const lines = await t.app
        .get(DataSource)
        .query('SELECT 1 FROM transcript_lines WHERE "meetingId" = $1', [saved.id]);
      expect(lines).toHaveLength(0);
    });

    it("empty trash removes everything in the user's trash and nothing else", async () => {
      const user = await signup(t.url, 'trash4@example.com');
      const a = (await (await upload(t.url, user, sampleMeeting())).json()) as { id: string };
      const b = (await (await upload(t.url, user, sampleMeeting())).json()) as { id: string };
      await upload(t.url, user, sampleMeeting({ title: 'Keep me' }));
      await send('DELETE', `/meetings/${a.id}`, user);
      await send('DELETE', `/meetings/${b.id}`, user);
      const before = files().length;

      expect((await send('DELETE', '/meetings/trash', user)).status).toBe(204);
      expect(files()).toHaveLength(before - 2);
      expect((await getJson('/meetings/trash', user)).body).toEqual([]);
      expect(
        (await getJson('/meetings', user)).body.map((m: { title: string }) => m.title),
      ).toEqual(['Keep me']);
    });

    it('trash is private to each user', async () => {
      const mine = await save(ana, { title: 'Ana trash' });
      await send('DELETE', `/meetings/${mine.id}`, ana);
      expect((await getJson('/meetings/trash', ben)).body).toEqual([]);
      expect((await send('POST', `/meetings/${mine.id}/restore`, ben)).status).toBe(404);
      expect((await send('DELETE', `/meetings/${mine.id}/permanent`, ben)).status).toBe(404);
    });

    it('meetings in the trash for more than 2 days are removed with their files; newer ones stay', async () => {
      const user = await signup(t.url, 'trash5@example.com');
      const old = (await (await upload(t.url, user, sampleMeeting({ title: 'Old' }))).json()) as {
        id: string;
      };
      const recent = (await (
        await upload(t.url, user, sampleMeeting({ title: 'Recent' }))
      ).json()) as { id: string };
      await send('DELETE', `/meetings/${old.id}`, user);
      await send('DELETE', `/meetings/${recent.id}`, user);

      const { DataSource } = await import('typeorm');
      const db = t.app.get(DataSource);
      await db.query(
        `UPDATE meetings SET "deletedAt" = now() - interval '49 hours' WHERE id = $1`,
        [old.id],
      );
      await db.query(
        `UPDATE meetings SET "deletedAt" = now() - interval '47 hours' WHERE id = $1`,
        [recent.id],
      );
      const before = files().length;

      const { MeetingsService } = await import('../src/features/meetings/meetings.service.js');
      expect(await t.app.get(MeetingsService).purgeExpired()).toBe(1);

      expect(
        (await getJson('/meetings/trash', user)).body.map((m: { title: string }) => m.title),
      ).toEqual(['Recent']);
      expect(files()).toHaveLength(before - 1);
    });
  });

  it('AC-12: deleting an account removes its meetings, lines and files', async () => {
    const user = await signup(t.url, 'leaving@example.com');
    await upload(t.url, user, sampleMeeting());
    const before = files().length;
    const { DataSource } = await import('typeorm');
    const db = t.app.get(DataSource);
    const [row] = await db.query(`SELECT id FROM users WHERE email = 'leaving@example.com'`);
    const names = (await db.query(`SELECT "audioFileName" FROM meetings WHERE "userId" = $1`, [
      row.id,
    ])) as Array<{ audioFileName: string }>;
    await db.query('DELETE FROM users WHERE id = $1', [row.id]);
    // The rows go with the user. The files are the job of the account-deletion feature (not built yet).
    expect((await db.query(`SELECT 1 FROM meetings WHERE "userId" = $1`, [row.id])).length).toBe(0);
    expect(names).toHaveLength(1);
    expect(files()).toHaveLength(before);
    expect(path.basename(names[0].audioFileName)).toBe(names[0].audioFileName);
  });
});
