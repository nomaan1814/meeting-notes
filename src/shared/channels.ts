// Names of the messages sent between the window and the main process.
export const Channel = {
  recordStart: 'record:start',
  recordPause: 'record:pause',
  recordStop: 'record:stop',
  meetingsList: 'meetings:list',
  meetingsGet: 'meetings:get',
  meetingsUpdate: 'meetings:update',
  meetingsShow: 'meetings:show',
} as const;
