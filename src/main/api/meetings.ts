import type { Meeting, MeetingInput, MeetingWithAudio, TranscriptLine } from '../../shared/types';
import type { ApiClient } from './client';

type Details = Meeting & { transcript: TranscriptLine[] };

export interface NewMeeting extends MeetingInput {
  transcript: TranscriptLine[];
  /** Keeps the original date of a meeting recorded earlier */
  createdAt?: string;
}

const post = (body?: object): RequestInit =>
  body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { method: 'POST' };

/** The meetings stored on the backend */
export function meetingsApi(api: ApiClient) {
  const id = (value: string) => encodeURIComponent(value);

  return {
    list: (search?: string) =>
      api.json<Meeting[]>(search?.trim() ? `/meetings?search=${encodeURIComponent(search.trim())}` : '/meetings'),

    async get(meetingId: string): Promise<MeetingWithAudio> {
      const [details, audio] = await Promise.all([
        api.json<Details>(`/meetings/${id(meetingId)}`),
        api.request(`/meetings/${id(meetingId)}/audio`).then((r) => r.arrayBuffer()),
      ]);
      return { ...details, wav: new Uint8Array(audio) };
    },

    async update(meetingId: string, changes: Partial<Pick<MeetingInput, 'title' | 'notes'>>): Promise<void> {
      await api.request(`/meetings/${id(meetingId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(changes),
      });
    },

    /** Uploads a finished meeting: the audio file and its details */
    async create(wav: Buffer, meeting: NewMeeting): Promise<string> {
      const form = new FormData();
      form.append('audio', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'meeting.wav');
      form.append('data', JSON.stringify(meeting));
      return (await api.json<{ id: string }>('/meetings', { method: 'POST', body: form })).id;
    },

    async remove(meetingId: string): Promise<void> {
      await api.request(`/meetings/${id(meetingId)}`, { method: 'DELETE' });
    },
    trash: () => api.json<Meeting[]>('/meetings/trash'),
    async restore(meetingId: string): Promise<void> {
      await api.request(`/meetings/${id(meetingId)}/restore`, post());
    },
    async deleteForever(meetingId: string): Promise<void> {
      await api.request(`/meetings/${id(meetingId)}/permanent`, { method: 'DELETE' });
    },
    async emptyTrash(): Promise<void> {
      await api.request('/meetings/trash', { method: 'DELETE' });
    },
  };
}
