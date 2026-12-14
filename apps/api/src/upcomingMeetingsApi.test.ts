import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";

import { buildApp } from "./app.js";

async function startApp(now: Date): Promise<FastifyInstance> {
  const app = buildApp({ now: () => now });
  await app.ready();
  return app;
}

async function createType(app: FastifyInstance, durationMinutes: number): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/meeting-types",
    payload: { name: `Звонок ${durationMinutes}`, description: "Описание", durationMinutes },
  });
  return response.json<{ id: string }>().id;
}

function book(app: FastifyInstance, meetingTypeId: string, startAt: string, guestName = "Анна") {
  return app.inject({
    method: "POST",
    url: "/meetings",
    payload: { meetingTypeId, startAt, guestName, guestContact: "@anna" },
  });
}

function listMeetings(app: FastifyInstance) {
  return app.inject({ method: "GET", url: "/meetings" });
}

describe("GET /meetings", () => {
  it("возвращает 200 и пустой массив, пока встреч нет", async () => {
    const app = await startApp(new Date("2026-12-04T09:00:00+03:00"));

    const response = await listMeetings(app);
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("возвращает созданную встречу с плоскими полями", async () => {
    const app = await startApp(new Date("2026-12-04T09:00:00+03:00"));
    const typeId = await createType(app, 30);
    await book(app, typeId, "2026-12-04T10:00:00+03:00");

    const response = await listMeetings(app);
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      {
        id: expect.any(String),
        meetingTypeId: typeId,
        meetingTypeName: "Звонок 30",
        startAt: "2026-12-04T10:00:00+03:00",
        endAt: "2026-12-04T10:30:00+03:00",
        durationMinutes: 30,
        guestName: "Анна",
        guestContact: "@anna",
      },
    ]);
  });

  it("возвращает тему разговора только у встреч, где она указана", async () => {
    const app = await startApp(new Date("2026-12-04T09:00:00+03:00"));
    const typeId = await createType(app, 30);
    await app.inject({
      method: "POST",
      url: "/meetings",
      payload: {
        meetingTypeId: typeId,
        startAt: "2026-12-04T10:00:00+03:00",
        guestName: "Анна",
        guestContact: "@anna",
        guestTopic: "Вопрос по оплате",
      },
    });
    await book(app, typeId, "2026-12-04T10:30:00+03:00", "Борис");

    const response = await listMeetings(app);
    await app.close();

    expect(response.statusCode).toBe(200);
    const meetings = response.json<Record<string, unknown>[]>();
    const withTopic = meetings.find((meeting) => meeting.guestName === "Анна");
    const withoutTopic = meetings.find((meeting) => meeting.guestName === "Борис");
    expect(withTopic).toMatchObject({ guestTopic: "Вопрос по оплате" });
    expect(withoutTopic).not.toHaveProperty("guestTopic");
  });

  it("отдаёт встречи по возрастанию начала независимо от порядка записи", async () => {
    const app = await startApp(new Date("2026-12-04T09:00:00+03:00"));
    const typeId = await createType(app, 30);
    await book(app, typeId, "2026-12-07T12:00:00+03:00", "Третий");
    await book(app, typeId, "2026-12-04T10:00:00+03:00", "Первый");
    await book(app, typeId, "2026-12-04T15:30:00+03:00", "Второй");

    const response = await listMeetings(app);
    await app.close();

    expect(response.json<{ guestName: string }[]>().map((meeting) => meeting.guestName)).toEqual([
      "Первый",
      "Второй",
      "Третий",
    ]);
  });

  it("исключает прошедшие встречи и встречу, начинающуюся ровно сейчас", async () => {
    let current = new Date("2026-12-04T09:00:00+03:00");
    const app = buildApp({ now: () => current });
    await app.ready();
    const typeId = await createType(app, 30);
    await book(app, typeId, "2026-12-04T10:00:00+03:00", "Прошедшая");
    await book(app, typeId, "2026-12-04T11:00:00+03:00", "Ровно сейчас");
    await book(app, typeId, "2026-12-04T11:30:00+03:00", "Предстоящая");

    current = new Date("2026-12-04T11:00:00+03:00");
    const response = await listMeetings(app);
    await app.close();

    expect(response.json<{ guestName: string }[]>().map((meeting) => meeting.guestName)).toEqual([
      "Предстоящая",
    ]);
  });
});
