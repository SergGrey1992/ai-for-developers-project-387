import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import openapiGlue from "@platformatic/fastify-openapi-glue";
import Fastify from "fastify";

import { registerApiErrorHandler } from "./errors.js";
import type { RouteHandlers } from "./generated/fastify.gen.js";
import { createMeetingsStore } from "./meetings.js";
import { createMeetingTypesStore } from "./meetingTypes.js";
import {
  isDateInBookingWindow,
  isDateString,
  listFreeSlots,
  overlapsAny,
  resolveBookableStart,
} from "./slots.js";
import { registerWebServing, stripApiPrefix } from "./webServing.js";

const specification = fileURLToPath(
  new URL("../../../packages/contract/openapi/openapi.yaml", import.meta.url),
);

function validationError(field: string, message: string) {
  return {
    code: "validation_error" as const,
    message: "Проверьте правильность заполнения полей.",
    fieldErrors: [{ field, message }],
  };
}

export type BuildAppOptions = {
  logger?: boolean;
  now?: () => Date;
  webRoot?: string;
};

export function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({
    logger: options.logger ?? false,
    rewriteUrl: options.webRoot ? (request) => stripApiPrefix(request.url ?? "/") : undefined,
  });
  const meetingTypes = createMeetingTypesStore();
  const meetings = createMeetingsStore();
  const now = options.now ?? (() => new Date());

  registerApiErrorHandler(app);

  const serviceHandlers: RouteHandlers = {
    getHealth(_request, reply) {
      reply.code(200).send({
        status: "ok",
        service: "call-calendar-api",
      });
    },
    listMeetingTypes(_request, reply) {
      reply.code(200).send(meetingTypes.list());
    },
    createMeetingType(request, reply) {
      reply.code(201).send(meetingTypes.create(request.body));
    },
    listMeetingTypeSlots(request, reply) {
      const { id } = request.params;
      const { date } = request.query;

      if (!isDateString(date)) {
        reply.code(400).send({
          code: "validation_error",
          message: "Проверьте правильность заполнения полей.",
          fieldErrors: [{ field: "date", message: "Укажите дату в формате ГГГГ-ММ-ДД." }],
        });
        return;
      }

      const currentNow = now();
      if (!isDateInBookingWindow(date, currentNow)) {
        reply.code(400).send({
          code: "validation_error",
          message: "Проверьте правильность заполнения полей.",
          fieldErrors: [
            { field: "date", message: "Дата должна быть в пределах 14 календарных дней." },
          ],
        });
        return;
      }

      const meetingType = meetingTypes.getById(id);
      if (!meetingType) {
        reply.code(404).send({
          code: "not_found",
          message: "Тип встречи не найден.",
        });
        return;
      }

      reply.code(200).send(
        listFreeSlots({
          meetingType,
          date,
          now: currentNow,
          meetings: meetings.list(),
        }),
      );
    },
    listMeetings(_request, reply) {
      const nowMs = now().getTime();
      reply.code(200).send(
        meetings
          .list()
          .filter((meeting) => Date.parse(meeting.startAt) > nowMs)
          .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)),
      );
    },
    createMeeting(request, reply) {
      const { meetingTypeId, startAt, guestName, guestContact, guestTopic } = request.body;

      const meetingType = meetingTypes.getById(meetingTypeId);
      if (!meetingType) {
        reply
          .code(400)
          .send(validationError("meetingTypeId", "Тип встречи не найден. Выберите другой тип."));
        return;
      }

      // Проверка и вставка выполняются синхронно, без await между ними:
      // в одном процессе это делает запись атомарной.
      const resolved = resolveBookableStart({ meetingType, startAt, now: now() });
      if (!resolved.ok) {
        reply.code(400).send(validationError("startAt", resolved.message));
        return;
      }

      if (overlapsAny(resolved, meetings.list())) {
        reply.code(409).send({ code: "slot_conflict", message: "Это время уже занято." });
        return;
      }

      const normalizedTopic = guestTopic?.trim();
      const meeting = {
        id: randomUUID(),
        meetingTypeId: meetingType.id,
        meetingTypeName: meetingType.name,
        startAt: resolved.startAt,
        endAt: resolved.endAt,
        durationMinutes: meetingType.durationMinutes,
        guestName,
        guestContact,
        ...(normalizedTopic ? { guestTopic: normalizedTopic } : {}),
      };
      meetings.add(meeting);
      reply.code(201).send(meeting);
    },
  };

  app.register(openapiGlue, {
    specification,
    serviceHandlers,
  });

  if (options.webRoot) {
    registerWebServing(app, options.webRoot);
  }

  return app;
}
