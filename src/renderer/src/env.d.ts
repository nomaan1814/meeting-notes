import type { MeetingsApi, RecorderApi } from '../../shared/types';

// Added to the window by the preload script
declare global {
  interface Window {
    recorder: RecorderApi;
    meetings: MeetingsApi;
  }
}
