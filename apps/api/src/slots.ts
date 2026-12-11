import type { MeetingType, Slot } from "./generated/types.gen.js";

const TIME_ZONE = "Europe/Minsk";
const WINDOW_DAYS = 14;
const WORK_START_MINUTES = 9 * 60;
const WORK_END_MINUTES = 18 * 60;
const MINSK_OFFSET_MINUTES = 3 * 60;
const WORK_END_LABEL = formatMinutes(WORK_END_MINUTES);

export type MeetingInterval = {
  startAt: string;
  endAt: string;
};

type DateParts = { year: number; month: number; day: number };

function parseDate(date: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function dateKey(parts: DateParts): string {
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function addDays(parts: DateParts, days: number): DateParts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function dayOfWeek(parts: DateParts): number {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

function isWorkday(parts: DateParts): boolean {
  const day = dayOfWeek(parts);
  return day >= 1 && day <= 5;
}

function compareDate(a: DateParts, b: DateParts): number {
  return dateKey(a).localeCompare(dateKey(b));
}

function zonedDateParts(now: Date): DateParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function minutesOfDayInZone(now: Date): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  return hour * 60 + minute;
}

function formatMinutes(totalMinutes: number): string {
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function toMinskIso(date: string, totalMinutes: number): string {
  return `${date}T${formatMinutes(totalMinutes)}:00+03:00`;
}

export function parseIsoToEpochMs(value: string): number | null {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi, s = "0", sign = "+", oh = "0", om = "0"] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  const offsetMinutes = (sign === "-" ? -1 : 1) * (Number(oh) * 60 + Number(om));
  if (Math.abs(offsetMinutes) > 14 * 60) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const utc = Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60_000;
  // Проверяем, что календарная дата существует (например, 2026-02-30 отвергается).
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

export function isValidDateString(date: string): boolean {
  return parseDate(date) !== null;
}

export function isDateInBookingWindow(date: string, now: Date): boolean {
  const target = parseDate(date);
  if (!target) return false;
  const today = zonedDateParts(now);
  const last = addDays(today, WINDOW_DAYS - 1);
  return compareDate(target, today) >= 0 && compareDate(target, last) <= 0;
}

export function listBookingDates(now: Date): string[] {
  const today = zonedDateParts(now);
  return Array.from({ length: WINDOW_DAYS }, (_, index) => dateKey(addDays(today, index)));
}

export function listFreeSlots(options: {
  meetingType: Pick<MeetingType, "durationMinutes">;
  date: string;
  now: Date;
  meetings: MeetingInterval[];
}): Slot[] {
  const { meetingType, date, now, meetings } = options;
  const target = parseDate(date);
  if (!target) return [];
  if (!isDateInBookingWindow(date, now)) return [];
  if (!isWorkday(target)) return [];

  const duration = meetingType.durationMinutes;
  if (!Number.isInteger(duration) || duration < 1 || duration > 540) return [];

  const today = zonedDateParts(now);
  const isToday = compareDate(target, today) === 0;
  const nowMinutes = minutesOfDayInZone(now);

  const busy = meetings
    .map((meeting) => {
      const start = parseIsoToEpochMs(meeting.startAt);
      const end = parseIsoToEpochMs(meeting.endAt);
      if (start === null || end === null) return null;
      return { start, end };
    })
    .filter((value): value is { start: number; end: number } => value !== null);

  const slots: Slot[] = [];
  for (
    let startMinutes = WORK_START_MINUTES;
    startMinutes + duration <= WORK_END_MINUTES;
    startMinutes += duration
  ) {
    if (isToday && startMinutes <= nowMinutes) {
      continue;
    }

    const startAt = toMinskIso(date, startMinutes);
    const endAt = toMinskIso(date, startMinutes + duration);
    const startMs = parseIsoToEpochMs(startAt);
    const endMs = parseIsoToEpochMs(endAt);
    if (startMs === null || endMs === null) continue;

    const overlaps = busy.some((interval) => startMs < interval.end && endMs > interval.start);
    if (overlaps) continue;

    slots.push({ startAt, endAt });
  }

  return slots;
}

export function isDateString(value: unknown): value is string {
  return typeof value === "string" && isValidDateString(value);
}

export type BookableStart =
  | { ok: true; date: string; startAt: string; endAt: string }
  | { ok: false; message: string };

export function resolveBookableStart(options: {
  meetingType: Pick<MeetingType, "durationMinutes">;
  startAt: string;
  now: Date;
}): BookableStart {
  const { meetingType, startAt, now } = options;
  const epoch = parseIsoToEpochMs(startAt);
  if (epoch === null) {
    return { ok: false, message: "Укажите время начала в формате ISO 8601 со смещением." };
  }

  if (epoch <= now.getTime()) {
    return { ok: false, message: "Время начала должно быть позже текущего момента." };
  }

  const local = new Date(epoch + MINSK_OFFSET_MINUTES * 60_000);
  const date = dateKey({
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
  });
  if (!isDateInBookingWindow(date, now)) {
    return { ok: false, message: `Дата должна быть в пределах ${WINDOW_DAYS} календарных дней.` };
  }
  if (!isWorkday(parseDate(date)!)) {
    return { ok: false, message: "В выходные запись недоступна." };
  }

  const startMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const duration = meetingType.durationMinutes;
  const onGrid =
    local.getUTCSeconds() === 0 &&
    local.getUTCMilliseconds() === 0 &&
    startMinutes >= WORK_START_MINUTES &&
    (startMinutes - WORK_START_MINUTES) % duration === 0;
  if (!onGrid) {
    return { ok: false, message: "Время начала не совпадает с сеткой слотов." };
  }
  if (startMinutes + duration > WORK_END_MINUTES) {
    return { ok: false, message: `Встреча должна закончиться не позже ${WORK_END_LABEL}.` };
  }

  return {
    ok: true,
    date,
    startAt: toMinskIso(date, startMinutes),
    endAt: toMinskIso(date, startMinutes + duration),
  };
}

export function overlapsAny(
  interval: { startAt: string; endAt: string },
  meetings: { startAt: string; endAt: string }[],
): boolean {
  const start = parseIsoToEpochMs(interval.startAt);
  const end = parseIsoToEpochMs(interval.endAt);
  if (start === null || end === null) return false;
  return meetings.some((meeting) => {
    const otherStart = parseIsoToEpochMs(meeting.startAt);
    const otherEnd = parseIsoToEpochMs(meeting.endAt);
    return otherStart !== null && otherEnd !== null && start < otherEnd && end > otherStart;
  });
}
