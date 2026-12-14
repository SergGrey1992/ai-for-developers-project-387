import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";

import { buildApp } from "./app.js";

const NOW = new Date("2026-12-04T09:00:00+03:00");

async function startApp(now = NOW): Promise<FastifyInstance> {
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

function book(app: FastifyInstance, meetingTypeId: string, startAt: string, extra = {}) {
  return app.inject({
    method: "POST",
    url: "/meetings",
    payload: {
      meetingTypeId,
      startAt,
      guestName: "Анна",
      guestContact: "@anna",
      ...extra,
    },
  });
}

async function freeStarts(app: FastifyInstance, typeId: string, date = "2026-12-04") {
  const response = await app.inject({
    method: "GET",
    url: `/meeting-types/${typeId}/slots?date=${date}`,
  });
  return response.json<{ startAt: string }[]>().map((slot) => slot.startAt.slice(11, 16));
}

describe("POST /meetings: успех", () => {
  it("создаёт встречу с плоскими полями типа, UUID и смещением +03:00", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
      meetingTypeId: typeId,
      meetingTypeName: "Звонок 30",
      startAt: "2026-12-04T10:00:00+03:00",
      endAt: "2026-12-04T10:30:00+03:00",
      durationMinutes: 30,
      guestName: "Анна",
      guestContact: "@anna",
    });
  });

  it("приводит startAt с другим смещением к Europe/Minsk", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T07:00:00+00:00");
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      startAt: "2026-12-04T10:00:00+03:00",
      endAt: "2026-12-04T10:30:00+03:00",
    });
  });

  it("обрезает пробелы у имени и контакта", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
      guestName: "  Анна  ",
      guestContact: "  anna@example.com ",
    });
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ guestName: "Анна", guestContact: "anna@example.com" });
  });

  it("создаёт встречу с темой разговора и обрезает пробелы", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
      guestTopic: "  Вопрос по оплате  ",
    });
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ guestTopic: "Вопрос по оплате" });
  });

  it("создаёт встречу с темой разговора длиной ровно 200 символов", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
      guestTopic: "а".repeat(200),
    });
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ guestTopic: "а".repeat(200) });
  });

  it("создаёт встречу без темы и не возвращает поле guestTopic", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).not.toHaveProperty("guestTopic");
  });

  it("сохраняет тему из одних пробелов как отсутствующую", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
      guestTopic: "   ",
    });
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).not.toHaveProperty("guestTopic");
  });

  it("занятый слот исчезает из выдачи слотов", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);
    expect(await freeStarts(app, typeId)).toContain("10:00");

    await book(app, typeId, "2026-12-04T10:00:00+03:00");
    const starts = await freeStarts(app, typeId);
    await app.close();

    expect(starts).not.toContain("10:00");
    expect(starts).toContain("10:30");
  });
});

describe("POST /meetings: валидация", () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ["пустое имя", { guestName: "   " }, "guestName"],
    ["слишком длинное имя", { guestName: "а".repeat(101) }, "guestName"],
    ["пустой контакт", { guestContact: "  " }, "guestContact"],
    ["слишком длинный контакт", { guestContact: "а".repeat(201) }, "guestContact"],
    ["startAt не дата", { startAt: "завтра" }, "startAt"],
    ["startAt без смещения", { startAt: "2026-12-04T10:00:00" }, "startAt"],
  ];

  for (const [title, extra, field] of cases) {
    it(`возвращает 400 для случая: ${title}`, async () => {
      const app = await startApp();
      const typeId = await createType(app, 30);

      const response = await book(app, typeId, "2026-12-04T10:00:00+03:00", extra);
      await app.close();

      expect(response.statusCode).toBe(400);
      const body = response.json<{ code: string; fieldErrors: { field: string }[] }>();
      expect(body.code).toBe("validation_error");
      expect(body.fieldErrors.map((item) => item.field)).toEqual([field]);
    });
  }

  it.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
  ])(
    "возвращает 400 для темы с внутренним переносом (%s), оставляет слот свободным и принимает корректную тему",
    async (_lineBreakName, lineBreak) => {
      const app = await startApp();
      const typeId = await createType(app, 30);

      const response = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
        guestTopic: `Вопрос${lineBreak}по расписанию`,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        code: "validation_error",
        message: "Проверьте правильность заполнения полей.",
        fieldErrors: [{ field: "guestTopic", message: "Тема должна быть в одну строку." }],
      });
      expect(await freeStarts(app, typeId)).toContain("10:00");

      const retry = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
        guestTopic: "Вопрос по расписанию",
      });
      await app.close();

      expect(retry.statusCode).toBe(201);
      expect(retry.json()).toMatchObject({ guestTopic: "Вопрос по расписанию" });
    },
  );

  it("возвращает 400 для темы длиннее 200 символов с понятным сообщением", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
      guestTopic: "а".repeat(201),
    });
    await app.close();

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      code: "validation_error",
      message: "Проверьте правильность заполнения полей.",
      fieldErrors: [{ field: "guestTopic", message: "Тема не должна быть длиннее 200 символов." }],
    });
  });

  it("возвращает 400 при отсутствии обязательных полей", async () => {
    const app = await startApp();

    const response = await app.inject({ method: "POST", url: "/meetings", payload: {} });
    await app.close();

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "validation_error",
      fieldErrors: [{ field: "meetingTypeId" }],
    });
  });

  it("возвращает 400 с ошибкой поля meetingTypeId для неизвестного типа", async () => {
    const app = await startApp();

    const response = await book(
      app,
      "00000000-0000-4000-8000-000000000000",
      "2026-12-04T10:00:00+03:00",
    );
    await app.close();

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "validation_error",
      fieldErrors: [{ field: "meetingTypeId" }],
    });
  });
});

describe("POST /meetings: правила времени", () => {
  const cases: [string, number, string][] = [
    ["прошлое", 30, "2026-12-03T10:00:00+03:00"],
    ["ровно сейчас", 30, "2026-12-04T09:00:00+03:00"],
    ["сегодня раньше текущего времени", 30, "2026-12-04T08:30:00+03:00"],
    ["суббота", 30, "2026-12-05T10:00:00+03:00"],
    ["воскресенье", 30, "2026-12-06T10:00:00+03:00"],
    ["вне окна записи", 30, "2026-12-18T10:00:00+03:00"],
    ["до начала рабочего дня", 30, "2026-12-07T08:30:00+03:00"],
    ["вне сетки", 30, "2026-12-07T10:15:00+03:00"],
    ["секунды вне сетки", 30, "2026-12-07T10:00:30+03:00"],
    ["старт ровно в 18:00", 30, "2026-12-07T18:00:00+03:00"],
    ["конец после 18:00", 25, "2026-12-07T17:45:00+03:00"],
  ];

  for (const [title, duration, startAt] of cases) {
    it(`возвращает 400 для случая: ${title}`, async () => {
      const app = await startApp();
      const typeId = await createType(app, duration);

      const response = await book(app, typeId, startAt);
      await app.close();

      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        code: "validation_error",
        fieldErrors: [{ field: "startAt" }],
      });
    });
  }

  it("принимает слот строго позже текущего момента", async () => {
    const app = await startApp(new Date("2026-12-04T09:59:59+03:00"));
    const typeId = await createType(app, 30);

    const response = await book(app, typeId, "2026-12-04T10:00:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(201);
  });

  it("принимает последний старт при длительности 25 минут (17:20)", async () => {
    const app = await startApp();
    const typeId = await createType(app, 25);

    const response = await book(app, typeId, "2026-12-07T17:20:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ endAt: "2026-12-07T17:45:00+03:00" });
  });
});

describe("POST /meetings: пересечения", () => {
  async function setup() {
    const app = await startApp();
    const type30 = await createType(app, 30);
    const type60 = await createType(app, 60);
    const type45 = await createType(app, 45);
    expect((await book(app, type60, "2026-12-04T10:00:00+03:00")).statusCode).toBe(201);
    return { app, type30, type60, type45 };
  }

  it("запрещает полное совпадение и возвращает 409 только с ApiError", async () => {
    const { app, type60 } = await setup();

    const response = await book(app, type60, "2026-12-04T10:00:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      code: "slot_conflict",
      message: "Это время уже занято.",
    });
  });

  it("при 409 с темой не создаёт вторую встречу и не меняет существующую", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);
    const first = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
      guestName: "Анна",
      guestContact: "@anna",
      guestTopic: "Первая тема",
    });
    expect(first.statusCode).toBe(201);
    const before = (await app.inject({ method: "GET", url: "/meetings" })).json();

    const conflict = await book(app, typeId, "2026-12-04T10:00:00+03:00", {
      guestName: "Борис",
      guestContact: "@boris",
      guestTopic: "Вторая тема",
    });
    const after = (await app.inject({ method: "GET", url: "/meetings" })).json();
    await app.close();

    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toEqual({
      code: "slot_conflict",
      message: "Это время уже занято.",
    });
    expect(after).toEqual(before);
  });

  it("запрещает частичное пересечение с началом занятого интервала", async () => {
    const { app, type45 } = await setup();

    // 45 мин: сетка 09:00, 09:45, 10:30 — 09:45–10:30 пересекается с 10:00–11:00
    const response = await book(app, type45, "2026-12-04T09:45:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(409);
  });

  it("запрещает частичное пересечение с концом занятого интервала", async () => {
    const { app, type45 } = await setup();

    const response = await book(app, type45, "2026-12-04T10:30:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(409);
  });

  it("запрещает вложенную встречу другого типа", async () => {
    const { app, type30 } = await setup();

    const response = await book(app, type30, "2026-12-04T10:30:00+03:00");
    await app.close();

    expect(response.statusCode).toBe(409);
  });

  it("разрешает касание границами с обеих сторон", async () => {
    const { app, type30 } = await setup();

    const before = await book(app, type30, "2026-12-04T09:30:00+03:00");
    const after = await book(app, type30, "2026-12-04T11:00:00+03:00");
    await app.close();

    expect(before.statusCode).toBe(201);
    expect(after.statusCode).toBe(201);
  });

  it("не создаёт встречу при 409 и не блокирует соседнее время", async () => {
    const { app, type30, type45 } = await setup();
    await book(app, type45, "2026-12-04T10:30:00+03:00");

    const starts = await freeStarts(app, type30);
    await app.close();

    expect(starts).not.toContain("10:00");
    expect(starts).not.toContain("10:30");
    expect(starts).toContain("11:00");
    expect(starts).toContain("09:30");
  });
});

describe("POST /meetings: страж пересечений", () => {
  it("отклонённая пересекающаяся запись не создаёт встречу и не меняет выдачу слотов", async () => {
    const app = await startApp();
    const type60 = await createType(app, 60);
    const type45 = await createType(app, 45);
    const type30 = await createType(app, 30);
    expect((await book(app, type60, "2026-12-04T10:00:00+03:00")).statusCode).toBe(201);
    const before = await freeStarts(app, type30);
    expect(before).not.toContain("10:00");
    expect(before).not.toContain("10:30");

    const rejected = await book(app, type45, "2026-12-04T10:30:00+03:00");
    const after = await freeStarts(app, type30);
    const sameSlotAgain = await book(app, type60, "2026-12-04T10:00:00+03:00");
    const free = await book(app, type30, "2026-12-04T11:00:00+03:00");
    await app.close();

    expect(rejected.statusCode).toBe(409);
    expect(after).toEqual(before);
    expect(sameSlotAgain.statusCode).toBe(409);
    expect(free.statusCode).toBe(201);
  });

  it("после 409 слот пересечения остаётся свободным для не пересекающейся записи", async () => {
    const app = await startApp();
    const type60 = await createType(app, 60);
    const type45 = await createType(app, 45);
    expect((await book(app, type60, "2026-12-04T10:00:00+03:00")).statusCode).toBe(201);

    const rejected = await book(app, type45, "2026-12-04T09:45:00+03:00");
    const neighbour = await book(app, type45, "2026-12-04T11:15:00+03:00");
    const starts = await freeStarts(app, type45);
    await app.close();

    expect(rejected.statusCode).toBe(409);
    expect(neighbour.statusCode).toBe(201);
    expect(starts).not.toContain("09:45");
    expect(starts).not.toContain("11:15");
    expect(starts).toContain("12:00");
  });
});

describe("POST /meetings: конкурентность", () => {
  it("при N одновременных запросах в один слот создаётся ровно одна встреча", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);

    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        book(app, typeId, "2026-12-04T10:00:00+03:00", { guestName: `Гость ${index}` }),
      ),
    );
    const starts = await freeStarts(app, typeId);
    await app.close();

    const codes = responses.map((response) => response.statusCode);
    expect(codes.filter((code) => code === 201)).toHaveLength(1);
    expect(codes.filter((code) => code === 409)).toHaveLength(19);
    expect(starts).not.toContain("10:00");
    expect(starts).toHaveLength(16);
  });

  it("одновременные запросы в разные слоты не мешают друг другу", async () => {
    const app = await startApp();
    const typeId = await createType(app, 30);
    const times = ["10:00", "10:30", "11:00", "11:30", "12:00"];

    const responses = await Promise.all(
      times.map((time) => book(app, typeId, `2026-12-04T${time}:00+03:00`)),
    );
    await app.close();

    expect(responses.map((response) => response.statusCode)).toEqual([201, 201, 201, 201, 201]);
  });

  it("пересекающиеся запросы разных типов: побеждает один", async () => {
    const app = await startApp();
    const type30 = await createType(app, 30);
    const type60 = await createType(app, 60);

    const responses = await Promise.all([
      book(app, type30, "2026-12-04T10:30:00+03:00"),
      book(app, type60, "2026-12-04T10:00:00+03:00"),
      book(app, type30, "2026-12-04T10:00:00+03:00"),
    ]);
    await app.close();

    const codes = responses.map((response) => response.statusCode);
    expect(codes.filter((code) => code === 201).length).toBeGreaterThanOrEqual(1);
    expect(codes.filter((code) => code === 201).length).toBeLessThanOrEqual(2);
    expect(codes.every((code) => code === 201 || code === 409)).toBe(true);
  });
});
