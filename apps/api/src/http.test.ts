import { expect, it } from "vitest";

import { buildApp } from "./app.js";

it("GET /meeting-types доступен по реальному HTTP и видит созданный тип", async () => {
  const app = buildApp();
  await app.listen({ host: "127.0.0.1", port: 0 });

  const address = app.server.address();
  if (address === null || typeof address === "string") {
    await app.close();
    throw new Error("Не удалось определить адрес тестового сервера");
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const emptyResponse = await fetch(`${baseUrl}/meeting-types`);
    expect(emptyResponse.status).toBe(200);
    expect(await emptyResponse.json()).toEqual([]);

    const createResponse = await fetch(`${baseUrl}/meeting-types`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Звонок 30 минут",
        description: "Короткий звонок",
        durationMinutes: 30,
      }),
    });
    expect(createResponse.status).toBe(201);

    const listResponse = await fetch(`${baseUrl}/meeting-types`);
    const list = (await listResponse.json()) as {
      name: string;
      description: string;
      durationMinutes: number;
    }[];
    expect(listResponse.status).toBe(200);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      name: "Звонок 30 минут",
      description: "Короткий звонок",
      durationMinutes: 30,
    });
  } finally {
    await app.close();
  }
});

it("повторная запись в тот же слот по реальному HTTP даёт 409 и слот исчезает из выдачи", async () => {
  const now = new Date("2026-12-04T09:00:00+03:00");
  const app = buildApp({ now: () => now });
  await app.listen({ host: "127.0.0.1", port: 0 });

  const address = app.server.address();
  if (address === null || typeof address === "string") {
    await app.close();
    throw new Error("Не удалось определить адрес тестового сервера");
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;
  const json = { "Content-Type": "application/json" };

  try {
    const typeResponse = await fetch(`${baseUrl}/meeting-types`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ name: "Звонок", description: "Описание", durationMinutes: 30 }),
    });
    const { id } = (await typeResponse.json()) as { id: string };

    const slotsUrl = `${baseUrl}/meeting-types/${id}/slots?date=2026-12-04`;
    const before = (await (await fetch(slotsUrl)).json()) as { startAt: string }[];
    const target = before[0];
    expect(target?.startAt).toBe("2026-12-04T09:30:00+03:00");

    const body = JSON.stringify({
      meetingTypeId: id,
      startAt: target?.startAt,
      guestName: "Анна",
      guestContact: "@anna",
    });
    const first = await fetch(`${baseUrl}/meetings`, { method: "POST", headers: json, body });
    expect(first.status).toBe(201);

    const second = await fetch(`${baseUrl}/meetings`, { method: "POST", headers: json, body });
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ code: "slot_conflict" });

    const after = (await (await fetch(slotsUrl)).json()) as { startAt: string }[];
    expect(after.map((slot) => slot.startAt)).not.toContain(target?.startAt);
    expect(after).toHaveLength(before.length - 1);
  } finally {
    await app.close();
  }
});
