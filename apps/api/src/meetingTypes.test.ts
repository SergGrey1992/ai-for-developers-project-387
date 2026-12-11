import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";

import { buildApp } from "./app.js";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const validPayload = {
  name: "Звонок 30 минут",
  description: "Короткий звонок",
  durationMinutes: 30,
};

async function startApp(): Promise<FastifyInstance> {
  const app = buildApp();
  await app.ready();
  return app;
}

describe("GET /meeting-types", () => {
  it("возвращает пустой массив, пока типов встреч нет", async () => {
    const app = await startApp();

    const response = await app.inject({ method: "GET", url: "/meeting-types" });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("возвращает созданные типы, новые первыми", async () => {
    const app = await startApp();

    await app.inject({ method: "POST", url: "/meeting-types", payload: validPayload });
    await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: { ...validPayload, name: "Второй тип" },
    });

    const response = await app.inject({ method: "GET", url: "/meeting-types" });
    await app.close();

    const body = response.json<{ name: string }[]>();
    expect(response.statusCode).toBe(200);
    expect(body.map((item) => item.name)).toEqual(["Второй тип", "Звонок 30 минут"]);
  });
});

describe("POST /meeting-types", () => {
  it("создаёт тип встречи с UUID и обрезает пробелы по краям", async () => {
    const app = await startApp();

    const response = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: {
        name: "  Звонок 30 минут  ",
        description: "  Короткий звонок  ",
        durationMinutes: 30,
      },
    });
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      id: expect.stringMatching(uuidPattern),
      name: "Звонок 30 минут",
      description: "Короткий звонок",
      durationMinutes: 30,
    });
  });

  it("показывает созданный тип в списке", async () => {
    const app = await startApp();

    const created = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: validPayload,
    });
    const list = await app.inject({ method: "GET", url: "/meeting-types" });
    await app.close();

    expect(list.json()).toEqual([created.json()]);
  });

  it("разрешает одинаковые названия типов встреч", async () => {
    const app = await startApp();

    const first = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: validPayload,
    });
    const second = await app.inject({
      method: "POST",
      url: "/meeting-types",
      payload: validPayload,
    });
    await app.close();

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(first.json<{ id: string }>().id).not.toBe(second.json<{ id: string }>().id);
  });
});

describe("валидация POST /meeting-types", () => {
  const invalidCases: { title: string; payload: Record<string, unknown>; field: string }[] = [
    {
      title: "пустое название",
      payload: { ...validPayload, name: "" },
      field: "name",
    },
    {
      title: "название только из пробелов",
      payload: { ...validPayload, name: "   " },
      field: "name",
    },
    {
      title: "название длиннее 100 символов",
      payload: { ...validPayload, name: "я".repeat(101) },
      field: "name",
    },
    {
      title: "пустое описание",
      payload: { ...validPayload, description: "" },
      field: "description",
    },
    {
      title: "описание только из пробелов",
      payload: { ...validPayload, description: "   " },
      field: "description",
    },
    {
      title: "описание длиннее 500 символов",
      payload: { ...validPayload, description: "я".repeat(501) },
      field: "description",
    },
    {
      title: "длительность меньше минуты",
      payload: { ...validPayload, durationMinutes: 0 },
      field: "durationMinutes",
    },
    {
      title: "длительность больше 540 минут",
      payload: { ...validPayload, durationMinutes: 541 },
      field: "durationMinutes",
    },
    {
      title: "дробная длительность",
      payload: { ...validPayload, durationMinutes: 30.5 },
      field: "durationMinutes",
    },
    {
      title: "отсутствующая длительность",
      payload: { name: "Звонок", description: "Описание" },
      field: "durationMinutes",
    },
  ];

  for (const { title, payload, field } of invalidCases) {
    it(`отклоняет ${title} с ApiError и ошибкой поля`, async () => {
      const app = await startApp();

      const response = await app.inject({ method: "POST", url: "/meeting-types", payload });
      const list = await app.inject({ method: "GET", url: "/meeting-types" });
      await app.close();

      expect(response.statusCode).toBe(400);
      const body = response.json<{
        code: string;
        message: string;
        fieldErrors: { field: string; message: string }[];
      }>();
      expect(body.code).toBe("validation_error");
      expect(body.message.length).toBeGreaterThan(0);
      expect(body.fieldErrors.some((error) => error.field === field)).toBe(true);
      expect(list.json()).toEqual([]);
    });
  }
});

describe("хранилище", () => {
  it("живёт в экземпляре приложения: новый экземпляр пуст, старый хранит данные", async () => {
    const firstApp = await startApp();
    await firstApp.inject({ method: "POST", url: "/meeting-types", payload: validPayload });

    const secondApp = await startApp();
    const secondList = await secondApp.inject({ method: "GET", url: "/meeting-types" });

    const firstList = await firstApp.inject({ method: "GET", url: "/meeting-types" });

    await secondApp.close();
    await firstApp.close();

    expect(secondList.json()).toEqual([]);
    expect(firstList.json()).toHaveLength(1);
  });
});
