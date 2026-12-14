import type { FastifyError, FastifyInstance } from "fastify";

import type { ApiError, FieldError } from "./generated/types.gen.js";

type ValidationDetail = {
  instancePath: string;
  keyword: string;
  params?: Record<string, unknown>;
};

const fieldMessages: Record<string, Record<string, string>> = {
  name: {
    required: "Укажите название типа встречи.",
    minLength: "Укажите название типа встречи.",
    maxLength: "Название не должно быть длиннее 100 символов.",
    type: "Название должно быть строкой.",
  },
  description: {
    required: "Укажите описание типа встречи.",
    minLength: "Укажите описание типа встречи.",
    maxLength: "Описание не должно быть длиннее 500 символов.",
    type: "Описание должно быть строкой.",
  },
  durationMinutes: {
    required: "Укажите длительность от 1 до 540 минут.",
    type: "Укажите длительность от 1 до 540 минут.",
    minimum: "Укажите длительность от 1 до 540 минут.",
    maximum: "Укажите длительность от 1 до 540 минут.",
  },
  meetingTypeId: {
    required: "Выберите тип встречи.",
    type: "Выберите тип встречи.",
  },
  startAt: {
    required: "Выберите время встречи.",
    type: "Выберите время встречи.",
  },
  guestName: {
    required: "Укажите имя.",
    minLength: "Укажите имя.",
    maxLength: "Имя не должно быть длиннее 100 символов.",
    type: "Имя должно быть строкой.",
  },
  guestContact: {
    required: "Укажите, как с вами связаться.",
    minLength: "Укажите, как с вами связаться.",
    maxLength: "Контакт не должен быть длиннее 200 символов.",
    type: "Контакт должен быть строкой.",
  },
  guestTopic: {
    maxLength: "Тема не должна быть длиннее 200 символов.",
    pattern: "Тема должна быть в одну строку.",
    type: "Тема должна быть строкой.",
  },
  date: {
    required: "Укажите дату в формате ГГГГ-ММ-ДД.",
    type: "Укажите дату в формате ГГГГ-ММ-ДД.",
  },
};

function fieldFromDetail(detail: ValidationDetail): string {
  if (detail.keyword === "required") {
    const missingProperty = detail.params?.missingProperty;
    return typeof missingProperty === "string" ? missingProperty : "";
  }

  return detail.instancePath.replace(/^\//, "").split("/")[0] ?? "";
}

function messageFor(field: string, keyword: string): string {
  return fieldMessages[field]?.[keyword] ?? "Проверьте значение поля.";
}

export function toValidationApiError(validation: ValidationDetail[]): ApiError {
  const fieldErrors = new Map<string, string>();

  for (const detail of validation) {
    const field = fieldFromDetail(detail) || "body";
    if (!fieldErrors.has(field)) {
      fieldErrors.set(field, messageFor(field, detail.keyword));
    }
  }

  return {
    code: "validation_error",
    message: "Проверьте правильность заполнения полей.",
    fieldErrors: [...fieldErrors].map<FieldError>(([field, message]) => ({ field, message })),
  };
}

function trimStringValues(value: unknown): void {
  if (value === null || typeof value !== "object") {
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      trimStringValues(item);
    }
    return;
  }

  const record = value as Record<string, unknown>;
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === "string") {
      record[key] = item.trim();
    } else {
      trimStringValues(item);
    }
  }
}

export function registerApiErrorHandler(app: FastifyInstance): void {
  app.addHook("preValidation", async (request) => {
    trimStringValues(request.body);
  });

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (!error.validation) {
      reply.send(error);
      return;
    }

    reply.code(400).send(toValidationApiError(error.validation as ValidationDetail[]));
  });
}
