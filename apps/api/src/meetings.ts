import type { Meeting } from "./generated/types.gen.js";

export type MeetingsStore = {
  list: () => Meeting[];
  add: (meeting: Meeting) => void;
};

export function createMeetingsStore(): MeetingsStore {
  const meetings: Meeting[] = [];
  return {
    list() {
      return [...meetings];
    },
    add(meeting) {
      meetings.push(meeting);
    },
  };
}
