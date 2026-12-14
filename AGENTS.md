# AGENTS.md

Учебный проект Хекслета «Календарь звонков», продолжение первой части. Реализовано: типы встреч, слоты на 14 дней, запись без пересечений, интерфейсы владельца и гостя, браузерный e2e-сценарий. Данные хранятся в памяти и сбрасываются при перезапуске API.

Продолжение начато от коммита [`bca4aff`](https://github.com/SergGrey1992/ai-for-developers-project-386/commit/bca4aff974562e36f8dd948bedb633120e879bc5) репозитория [ai-for-developers-project-386](https://github.com/SergGrey1992/ai-for-developers-project-386). Исходная спецификация и ссылки на решения первой части перечислены в `README.md`.

## Структура

```text
apps/api              Fastify API
apps/web              React + Vite
packages/contract     TypeSpec-контракт → OpenAPI
apps/e2e              Playwright-сценарий (Chromium)
packages/sdk          сгенерированный TypeScript-клиент
```

## Команды

Установка, запуск, сборка и проверки описаны в `README.md`. Используйте mise, а не системные `node`/`pnpm`; прямые pnpm-команды запускайте через `mise exec --`.

- `mise run check` — обязательная полная проверка перед коммитом и пушем (генерация, lint, format, типы, `test`, `test:e2e`); её же запускает CI.
- Свежий клон: `mise trust && mise install && mise run install` (ставит и Chromium).
- Docker: `Dockerfile` в корне собирает один образ с API и фронтендом (`docker build -t call-calendar .`, `docker run -e PORT=8080 -p 8080:8080 call-calendar`); подробности в `README.md`.
- Один тест: `mise exec -- pnpm --filter @call-calendar/api exec vitest run src/app.test.ts` (для web аналогично с `@call-calendar/web`).

## Генерация

`packages/contract/main.tsp` → `openapi.yaml` → SDK и типы API. Сгенерированные файлы в `packages/contract/openapi/`, `packages/sdk/src/generated/` и `apps/api/src/generated/` нельзя редактировать вручную — меняйте контракт и запускайте `mise run gen`.

## Конвенции

- Сообщения коммитов — Conventional Commits: `feat: ...`, `fix: ...`, `chore: ...`.
- Коммит реализации должен ссылаться на номер тикета, например `feat: запись на свободный слот (#12)`.
- UI-тексты и названия тестов — на русском.

## Agent skills

### Issue tracker

Issues and specs for the continuation live as GitHub issues in this repo: https://github.com/SergGrey1992/ai-for-developers-project-387/issues. Исторические обсуждения первой части остаются в [ai-for-developers-project-386](https://github.com/SergGrey1992/ai-for-developers-project-386/issues). See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.

## Комментарии агента в GitHub

При прямой публикации комментария через `gh` или API добавляйте первой строкой
`<!-- opencode-agent-reply -->`. Workflow пропускает комментарии с этой меткой
и штатные ответы OpenCode с футером запуска, даже если в тексте есть команда.
