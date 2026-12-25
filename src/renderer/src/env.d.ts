import type { AuthApi, MeetingsApi, RecorderApi, TranscriptApi } from '../../shared/types';

// Added to the window by the preload script
declare global {
  interface Window {
    recorder: RecorderApi;
    transcript: TranscriptApi;
    meetings: MeetingsApi;
    auth: AuthApi;
  }
}
