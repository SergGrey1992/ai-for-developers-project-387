import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyRequest } from "fastify";

export const API_PREFIX = "/api";

// Браузер ходит в API по /api/..., как через прокси Vite в режиме разработки.
export function stripApiPrefix(url: string): string {
  if (url === API_PREFIX) {
    return "/";
  }
  return url.startsWith(`${API_PREFIX}/`) || url.startsWith(`${API_PREFIX}?`)
    ? url.slice(API_PREFIX.length)
    : url;
}

function isApiRequest(request: FastifyRequest): boolean {
  const original = request.originalUrl;
  return original === API_PREFIX || original.startsWith(`${API_PREFIX}/`);
}

export function registerWebServing(app: FastifyInstance, webRoot: string) {
  app.register(fastifyStatic, { root: webRoot });

  app.setNotFoundHandler((request, reply) => {
    if (request.method === "GET" && !isApiRequest(request)) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ code: "not_found", message: "Ресурс не найден." });
  });
}
