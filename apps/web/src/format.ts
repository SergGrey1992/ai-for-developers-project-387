export const TIME_ZONE = "Europe/Minsk";

export function parseDate(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

export function formatShortDate(date: string): string {
  const { year, month, day } = parseDate(date);
  const weekday = new Intl.DateTimeFormat("ru-RU", { weekday: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)))
    .replace(".", "");
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized}, ${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}`;
}

export function formatFullDate(date: string): string {
  return `${formatShortDate(date)}.${parseDate(date).year}`;
}

export function isWeekend(date: string): boolean {
  const { year, month, day } = parseDate(date);
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dayOfWeek === 0 || dayOfWeek === 6;
}

export function timeFromIso(value: string): string {
  const match = /T(\d{2}:\d{2})/.exec(value);
  return match?.[1] ?? value;
}

export function formatMeetingRange(startAt: string, endAt: string): string {
  return `${formatFullDate(startAt.slice(0, 10))}, ${timeFromIso(startAt)}–${timeFromIso(endAt)} (${TIME_ZONE})`;
}
