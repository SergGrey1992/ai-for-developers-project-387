import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";

import { buildApp } from "./app.js";

async function startApp(now = new Date("2026-12-04T10:00:00+03:00")): Promise<FastifyInstance> {
  const app = buildApp({ now: () => now });
  await app.ready();
  return app;
}

describe("GET /meeting-types/{id}/slots", () => {
  it("возвращает свободные слоты по возрастанию в ISO 8601 со смещением +03:00", async () => {
    const app = await startApp(new Date("2026-12-04T06:00:00+03:00"));
    const created = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: { name: "Звонок", description: "Описание", durationMinutes: 60 },
    });
    const { id } = created.json<{ id: string }>();

    const response = await app.inject({
      method: "GET",
      url: `/meeting-types/${id}/slots?date=2026-12-04`,
    });
    await app.close();

    expect(response.statusCode).toBe(200);
    const slots = response.json<{ startAt: string; endAt: string }[]>();
    expect(slots[0]).toEqual({
      startAt: "2026-12-04T09:00:00+03:00",
      endAt: "2026-12-04T10:00:00+03:00",
    });
    expect(slots.at(-1)).toEqual({
      startAt: "2026-12-04T17:00:00+03:00",
      endAt: "2026-12-04T18:00:00+03:00",
    });
    const starts = slots.map((slot) => slot.startAt);
    expect(starts).toEqual([...starts].sort());
  });

  it("возвращает 404 для неизвестного типа встречи", async () => {
    const app = await startApp();

    const response = await app.inject({
      method: "GET",
      url: "/meeting-types/00000000-0000-4000-8000-000000000000/slots?date=2026-12-04",
    });
    await app.close();

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      code: "not_found",
      message: "Тип встречи не найден.",
    });
  });

  it("возвращает 400 для невалидной даты", async () => {
    const app = await startApp();

    const response = await app.inject({
      method: "GET",
      url: "/meeting-types/00000000-0000-4000-8000-000000000000/slots?date=2026-2-4",
    });
    await app.close();

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "validation_error",
      fieldErrors: [{ field: "date", message: "Укажите дату в формате ГГГГ-ММ-ДД." }],
    });
  });

  it("возвращает 400 для даты вне окна 14 дней", async () => {
    const app = await startApp(new Date("2026-12-04T10:00:00+03:00"));
    const created = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: { name: "Звонок", description: "Описание", durationMinutes: 30 },
    });
    const { id } = created.json<{ id: string }>();

    const response = await app.inject({
      method: "GET",
      url: `/meeting-types/${id}/slots?date=2026-12-18`,
    });
    await app.close();

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "validation_error",
      fieldErrors: [{ field: "date", message: "Дата должна быть в пределах 14 календарных дней." }],
    });
  });

  it("возвращает 200 и пустой массив для выходного дня", async () => {
    const app = await startApp(new Date("2026-12-04T10:00:00+03:00"));
    const created = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: { name: "Звонок", description: "Описание", durationMinutes: 30 },
    });
    const { id } = created.json<{ id: string }>();

    const response = await app.inject({
      method: "GET",
      url: `/meeting-types/${id}/slots?date=2026-12-05`,
    });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("возвращает 200 и пустой массив, если свободных слотов на день не осталось", async () => {
    const app = await startApp(new Date("2026-12-04T19:00:00+03:00"));
    const created = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: { name: "Звонок", description: "Описание", durationMinutes: 30 },
    });
    const { id } = created.json<{ id: string }>();

    const response = await app.inject({
      method: "GET",
      url: `/meeting-types/${id}/slots?date=2026-12-04`,
    });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });
});
