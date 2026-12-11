import {
  client,
  createMeetingType,
  listMeetingTypes,
  listMeetings,
  type CreateMeetingTypeRequest,
  type Meeting,
  type MeetingType,
} from "@call-calendar/sdk";

client.setConfig({ baseUrl: import.meta.env.VITE_API_URL ?? "/api" });

export type { Meeting, MeetingType };

export async function fetchMeetingTypes(): Promise<MeetingType[]> {
  const { data } = await listMeetingTypes({ throwOnError: true });
  return data;
}

export async function addMeetingType(input: CreateMeetingTypeRequest): Promise<MeetingType> {
  const { data } = await createMeetingType({ body: input, throwOnError: true });
  return data;
}

export async function fetchUpcomingMeetings(): Promise<Meeting[]> {
  const { data } = await listMeetings({ throwOnError: true });
  return data;
}
