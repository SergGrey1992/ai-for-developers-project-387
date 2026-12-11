import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp } from "./app.js";

let webRoot: string;

beforeAll(() => {
  webRoot = mkdtempSync(join(tmpdir(), "call-calendar-web-"));
  mkdirSync(join(webRoot, "assets"));
  writeFileSync(join(webRoot, "index.html"), "<!doctype html><title>Календарь звонков</title>");
  writeFileSync(join(webRoot, "assets", "app.js"), "console.log('app');");
});

afterAll(() => {
  rmSync(webRoot, { recursive: true, force: true });
});

describe("раздача фронтенда вместе с API", () => {
  it("главная страница отдаёт index.html", async () => {
    const app = buildApp({ webRoot });
    const response = await app.inject({ method: "GET", url: "/" });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Календарь звонков");
  });

  it("клиентские маршруты /booking и /owner отдают index.html", async () => {
    const app = buildApp({ webRoot });

    for (const url of ["/booking", "/owner"]) {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("text/html");
      expect(response.body).toContain("Календарь звонков");
    }
    await app.close();
  });

  it("статические файлы отдаются как есть", async () => {
    const app = buildApp({ webRoot });
    const response = await app.inject({ method: "GET", url: "/assets/app.js" });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("console.log('app');");
  });

  it("API доступно по префиксу /api, как в режиме разработки", async () => {
    const app = buildApp({ webRoot });

    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ status: "ok", service: "call-calendar-api" });

    const list = await app.inject({ method: "GET", url: "/api/meeting-types" });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual([]);

    const created = await app.inject({
      method: "POST",
      url: "/api/meeting-types",
      payload: { name: "Звонок", description: "Короткий звонок", durationMinutes: 30 },
    });
    expect(created.statusCode).toBe(201);

    const after = await app.inject({ method: "GET", url: "/api/meeting-types" });
    expect(after.json()).toHaveLength(1);
    await app.close();
  });

  it("GET /health работает и без префикса", async () => {
    const app = buildApp({ webRoot });
    const response = await app.inject({ method: "GET", url: "/health" });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe("ok");
  });

  it("неизвестный путь под /api отвечает 404, а не страницей приложения", async () => {
    const app = buildApp({ webRoot });
    const response = await app.inject({ method: "GET", url: "/api/unknown" });
    await app.close();

    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).not.toContain("text/html");
  });

  it("без webRoot фронтенд не раздаётся", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/booking" });
    await app.close();

    expect(response.statusCode).toBe(404);
  });
});
