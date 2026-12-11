import { describe, expect, it } from "vitest";

import { listFreeSlots, type MeetingInterval } from "./slots.js";

const meetingType = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Звонок",
  description: "Описание",
  durationMinutes: 30,
};

describe("listFreeSlots", () => {
  it("строит сетку от 09:00 шагом длительности и не включает слот, заканчивающийся после 18:00", () => {
    const slots = listFreeSlots({
      meetingType: { ...meetingType, durationMinutes: 25 },
      date: "2026-12-04",
      now: new Date("2026-12-04T06:00:00+03:00"),
      meetings: [],
    });

    expect(slots[0]).toEqual({
      startAt: "2026-12-04T09:00:00+03:00",
      endAt: "2026-12-04T09:25:00+03:00",
    });
    expect(slots.at(-1)).toEqual({
      startAt: "2026-12-04T17:20:00+03:00",
      endAt: "2026-12-04T17:45:00+03:00",
    });
    expect(slots.some((slot) => slot.startAt === "2026-12-04T17:45:00+03:00")).toBe(false);
  });

  it("для длительности 60 минут последний старт 17:00", () => {
    const slots = listFreeSlots({
      meetingType: { ...meetingType, durationMinutes: 60 },
      date: "2026-12-04",
      now: new Date("2026-12-04T06:00:00+03:00"),
      meetings: [],
    });

    expect(slots.at(-1)).toEqual({
      startAt: "2026-12-04T17:00:00+03:00",
      endAt: "2026-12-04T18:00:00+03:00",
    });
  });

  it("для длительности 540 минут единственный слот 09:00-18:00", () => {
    const slots = listFreeSlots({
      meetingType: { ...meetingType, durationMinutes: 540 },
      date: "2026-12-04",
      now: new Date("2026-12-04T06:00:00+03:00"),
      meetings: [],
    });

    expect(slots).toEqual([
      {
        startAt: "2026-12-04T09:00:00+03:00",
        endAt: "2026-12-04T18:00:00+03:00",
      },
    ]);
  });

  it("исключает слоты, начало которых не строго позже текущего момента", () => {
    const slots = listFreeSlots({
      meetingType: { ...meetingType, durationMinutes: 30 },
      date: "2026-12-04",
      now: new Date("2026-12-04T10:00:00+03:00"),
      meetings: [],
    });

    expect(slots[0]?.startAt).toBe("2026-12-04T10:30:00+03:00");
    expect(slots.some((slot) => slot.startAt === "2026-12-04T10:00:00+03:00")).toBe(false);
  });

  it("возвращает пустой массив для выходного дня", () => {
    const slots = listFreeSlots({
      meetingType,
      date: "2026-12-05",
      now: new Date("2026-12-04T10:00:00+03:00"),
      meetings: [],
    });

    expect(slots).toEqual([]);
  });

  it("возвращает пустой массив для даты вне окна 14 календарных дат", () => {
    const slots = listFreeSlots({
      meetingType,
      date: "2026-12-18",
      now: new Date("2026-12-04T10:00:00+03:00"),
      meetings: [],
    });

    expect(slots).toEqual([]);
  });

  it("возвращает пустой массив для прошедшей даты в прошлом относительно сегодня", () => {
    const slots = listFreeSlots({
      meetingType,
      date: "2026-12-03",
      now: new Date("2026-12-04T10:00:00+03:00"),
      meetings: [],
    });

    expect(slots).toEqual([]);
  });

  it("возвращает пустой массив для невалидной даты", () => {
    const slots = listFreeSlots({
      meetingType,
      date: "2026-2-4",
      now: new Date("2026-12-04T10:00:00+03:00"),
      meetings: [],
    });

    expect(slots).toEqual([]);
  });

  it("исключает слоты, пересекающиеся с существующими встречами, но оставляет касание границами", () => {
    const meetings: MeetingInterval[] = [
      {
        startAt: "2026-12-04T09:30:00+03:00",
        endAt: "2026-12-04T10:00:00+03:00",
      },
    ];

    const slots = listFreeSlots({
      meetingType,
      date: "2026-12-04",
      now: new Date("2026-12-04T06:00:00+03:00"),
      meetings,
    });

    expect(slots.some((slot) => slot.startAt === "2026-12-04T09:30:00+03:00")).toBe(false);
    expect(slots.some((slot) => slot.startAt === "2026-12-04T09:00:00+03:00")).toBe(true);
    expect(slots.some((slot) => slot.startAt === "2026-12-04T10:00:00+03:00")).toBe(true);
  });
});
