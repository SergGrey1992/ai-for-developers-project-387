import { expect, it } from "vitest";

import { buildApp } from "./app.js";

it("GET /health отвечает 200 и status=ok", async () => {
  const app = buildApp();
  await app.ready();

  const response = await app.inject({ method: "GET", url: "/health" });
  await app.close();

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({
    status: "ok",
    service: "call-calendar-api",
  });
});
