# Календарь звонков (продолжение)

[![hexlet-check](https://github.com/SergGrey1992/ai-for-developers-project-387/actions/workflows/hexlet-check.yml/badge.svg)](https://github.com/SergGrey1992/ai-for-developers-project-387/actions)

Продолжение учебного проекта Хекслета «Календарь звонков». Задание Хекслета: «Интегрируйте работу агентов в GitHub проект».

- Учебный проект Хекслета: https://ru.hexlet.io/programs/ai-for-developers
- Как это должно работать: https://files.hexlet.app/a/2ipc5m

## Продолжение проекта

Приложение перенесено из первой части без изменений функциональности:

- Исходный репозиторий: https://github.com/SergGrey1992/ai-for-developers-project-386
- Продолжение начато от коммита [`bca4aff`](https://github.com/SergGrey1992/ai-for-developers-project-386/commit/bca4aff974562e36f8dd948bedb633120e879bc5) (`fix: e2e ждёт слоты выбранной даты и не зависит от времени суток (#14)`).
- Исходная спецификация: [issue #7 «Спецификация: основная функциональность "Календаря звонков"»](https://github.com/SergGrey1992/ai-for-developers-project-386/issues/7).
- Карта решений и обсуждения первой части: [issue #1](https://github.com/SergGrey1992/ai-for-developers-project-386/issues/1), решения по времени, сценариям, критериям приёмки и API-контракту — [#2](https://github.com/SergGrey1992/ai-for-developers-project-386/issues/2), [#3](https://github.com/SergGrey1992/ai-for-developers-project-386/issues/3), [#4](https://github.com/SergGrey1992/ai-for-developers-project-386/issues/4), [#5](https://github.com/SergGrey1992/ai-for-developers-project-386/issues/5), [#6](https://github.com/SergGrey1992/ai-for-developers-project-386/issues/6).
- Принятые архитектурные решения: [docs/adr](docs/adr/), перенесены из первого проекта.
- Текущий трекер: https://github.com/SergGrey1992/ai-for-developers-project-387/issues. Новые задачи и спецификации продолжения создавайте здесь; исторические обсуждения остаются в трекере первой части.

## Сценарий использования

1. **Владелец создаёт тип встречи.** В интерфейсе владельца он указывает название, описание и длительность встречи. Тип сразу появляется в каталоге, который видит гость.
2. **Гость выбирает тип встречи и время.** Без регистрации гость открывает каталог, выбирает подходящий тип и видит календарь на ближайшие 14 дней. В рабочие часы владельца отображаются только свободные слоты; длительность слота равна длительности выбранного типа встречи.
3. **Гость записывается.** Он выбирает свободный слот и подтверждает запись. Занятое время исчезает из календаря, а пересечься с уже существующей встречей нельзя — в том числе при одновременных запросах.
4. **Владелец видит запись.** Новая встреча сразу появляется в списке предстоящих встреч владельца вместе с типом, датой и временем. Запись отображается среди встреч всех типов.

Сейчас реализован весь сценарий: API с каталогом типов встреч, слотами на 14 дней и записью без пересечений; web-интерфейс владельца и гостя; браузерный сценарий Playwright. Данные хранятся в памяти процесса и сбрасываются при каждом перезапуске API — база данных не используется.

## Стек

- **Монорепозиторий:** pnpm workspaces.
- **Контракт:** TypeSpec → OpenAPI 3.0.
- **SDK:** TypeScript-клиент, сгенерированный [Hey API](https://heyapi.dev/) из OpenAPI.
- **Бэкенд:** Node.js, Fastify, `@platformatic/fastify-openapi-glue` (маршруты и валидация по контракту).
- **Фронтенд:** React, Vite.
- **Проверки:** Vitest, Playwright (Chromium), oxlint, oxfmt, `tsc`.
- **Инструменты:** mise (версии Node.js и pnpm, задачи), hk (Git-хуки).

## Структура

```text
apps/
  api/                 Fastify API
  web/                 React-приложение
  e2e/                 Браузерный сценарий Playwright
packages/
  contract/            TypeSpec-контракт и сгенерированный OpenAPI
  sdk/                 Сгенерированный TypeScript SDK для web
```

Генерация идёт по цепочке:

```text
packages/contract/main.tsp
  → packages/contract/openapi/openapi.yaml
  → packages/sdk/src/generated      (fetch-клиент для web)
  → apps/api/src/generated          (типы и RouteHandlers для Fastify)
```

Сгенерированные файлы не хранятся в репозитории: их создаёт `mise run gen`. Эта же команда выполняется перед `dev`, `build` и `check`.

## Установка

Понадобятся [mise](https://mise.jdx.dev/) и Git. Версии Node.js и pnpm зафиксированы в `mise.toml`, отдельно устанавливать их не нужно.

```bash
git clone https://github.com/SergGrey1992/ai-for-developers-project-387.git
cd ai-for-developers-project-387

# Один раз: подтвердить конфигурацию проекта
mise trust

# Установить Node.js, pnpm и hk нужных версий
mise install

# Установить зависимости и Chromium для Playwright
mise run install
```

На Linux Chromium может потребовать системные библиотеки: `mise exec -- pnpm --filter @call-calendar/e2e exec playwright install-deps chromium` (в CI это отдельный шаг).

## Запуск

```bash
mise run dev
```

- Web: http://localhost:5173
- API: http://127.0.0.1:3000
- Проверка API: http://127.0.0.1:3000/health

Vite проксирует запросы с `/api` на API — это понадобится странице записи. При необходимости адрес API можно переопределить переменной окружения `VITE_API_URL`.

Перед запуском автоматически генерируются OpenAPI и TypeScript SDK.

### Сборка

```bash
mise run build
```

Собирает API в `apps/api/dist` и web в `apps/web/dist`.

Запуск собранного API:

```bash
mise exec -- pnpm --filter @call-calendar/api start
```

Предпросмотр собранного web:

```bash
mise exec -- pnpm --filter @call-calendar/web preview
```

## Запуск в Docker

В корне лежит `Dockerfile`: один контейнер отдаёт и фронтенд, и API на одном порту. Внешняя база данных не нужна. Нужен только [Docker](https://docs.docker.com/get-docker/); Node.js и mise на машине не требуются.

```bash
docker build -t call-calendar .
docker run --rm -p 8080:8080 -e PORT=8080 call-calendar
```

- Приложение: http://localhost:8080 (главная, `/booking`, `/owner`).
- API: http://localhost:8080/api (например, `/api/health`; `/health` без префикса тоже работает).
- Порт контейнер берёт из переменной `PORT`; без неё слушает `3000`. Порт в `-p` должен совпадать с `PORT`.

При сборке образа цепочка TypeSpec → OpenAPI → SDK выполняется заново (`pnpm run build`), в образ попадают только собранные API и фронтенд. Сервер в контейнере раздаёт собранный фронтенд из каталога из переменной `WEB_DIST` (в образе она уже задана) и принимает API по префиксу `/api`, как прокси Vite в режиме разработки.

**Данные хранятся в памяти процесса и сбрасываются при каждом перезапуске контейнера.** Типы встреч и записи не переживают `docker restart` и новый `docker run`.

В образ не попадают секреты: приложению они не нужны, `.env` исключён через `.dockerignore`.

## Публичная ссылка и Render

### Работающее приложение

Первая часть приложения опубликована на Render: **https://call-calendar-3bdi.onrender.com** (главная, `/booking` для гостя, `/owner` для владельца; API — `/api`, проверка — `/health`). Ссылка продолжает работать; сервис собран из репозитория первой части.

Для продолжения можно развернуть этот репозиторий тем же способом: Render собирает сервис из `Dockerfile` в корне, передаёт `PORT` (по умолчанию `10000`), приложение слушает его на `0.0.0.0`, внешняя база не нужна. Health Check Path `/health` Render MCP задать не умеет, его указывают вручную: **Settings → Health Check Path** в Dashboard.

### Особенности бесплатного тарифа

- **Данные хранятся в памяти и сбрасываются** при каждом перезапуске и деплое сервиса. Это же происходит после «засыпания»: на бесплатном тарифе Render останавливает сервис после простоя, и первый запрос после паузы выполняется медленно, а созданные типы встреч и записи пропадают.
- Не оставляйте в приложении реальные данные гостей: любой посетитель `/owner` видит имена и контакты.

### Подключение Render MCP в OpenCode

[Render MCP](https://render.com/docs/mcp-server) — это адрес `https://mcp.render.com/mcp`, через который агент OpenCode может смотреть сервисы, логи и деплои Render. Он может менять переменные окружения и запускать деплой, поэтому подключайте его осознанно.

В проекте уже есть `opencode.jsonc` с сервером `render`. В нём **нет ключей**: заголовок берёт значение из переменной окружения `RENDER_API_KEY`, а сервер по умолчанию выключен (`disabled`). Для OpenCode используется вход по API-ключу: сервер авторизации Render не поддерживает самостоятельную регистрацию клиентов, а готовые OAuth-клиенты Render выдаёт только своим плагинам.

1. Войдите в [Render Dashboard](https://dashboard.render.com/) (или зарегистрируйтесь через [Sign up](https://dashboard.render.com/register)).
2. Откройте [Account Settings → API Keys](https://dashboard.render.com/u/settings?add-api-key) и нажмите **Create API key**. Дайте ключу имя, выберите **один workspace** и минимально нужные права. Для просмотра сервисов и логов хватит **Read only**; для создания сервиса и деплоя нужны права на запись. Ключ показывается один раз, скопируйте его.
3. Сохраните ключ в переменной окружения, а не в файле проекта. Например, добавьте в `~/.zshrc`:

   ```bash
   export RENDER_API_KEY="<ваш ключ>"
   ```

   Откройте новый терминал и полностью перезапустите OpenCode, чтобы он увидел переменную.
4. В проекте выполните `opencode mcp list`: сервер `render` должен быть в списке. Откройте в OpenCode `/mcps`, выберите `render` и подключите его. Если сервер не включается из-за `disabled`, временно поставьте в `opencode.jsonc` `"disabled": false` и **не коммитьте** это изменение.
5. Попросите агента выбрать workspace, например: «Покажи мои workspace в Render и выбери нужный».

Ограничения Render MCP: он умеет создавать web-сервисы (в том числе с Docker-рантаймом из Git-репозитория, но не из готового образа в реестре), смотреть логи и деплои и менять переменные окружения. Остальные настройки сервиса и удаление делаются в Dashboard. Чтобы Render мог собрать сервис из репозитория, подключите GitHub-аккаунт в Dashboard (**Account Settings → Git providers**).

Для создания сервиса через MCP ключу нужны права **Read & write** на Services (только просмотр даёт ошибку `forbidden`).

Не записывайте ключ в `opencode.jsonc`, `.env`, README и историю Git. Если ключ утёк, отзовите его на странице API Keys в Dashboard и создайте новый.

## Проверки

Одна команда выполняет по порядку: генерацию кода, линтер, проверку форматирования, проверку типов, тесты и браузерный сценарий:

```bash
mise run check
```

Скрытых отдельных команд нет: то, что запускает `check`, запускают и CI, и pre-push.

Отдельные задачи:

```bash
mise run gen        # TypeSpec → OpenAPI → SDK
mise run lint       # oxlint + oxfmt --check
mise run typecheck  # tsc --noEmit во всех пакетах
mise run test       # Vitest: домен, API, прямые HTTP-запросы, UI
mise run test:e2e   # Playwright: настоящие API и web в Chromium
```

### Браузерный сценарий (Playwright)

Сценарий `apps/e2e` запускает настоящие API (порт 3100) и web (порт 5180) и проходит в Chromium путь «владелец создаёт тип → гость записывается → владелец видит встречу». Порты отличаются от `mise run dev` (3000 и 5173), поэтому сценарий не мешает запущенной разработке и pre-push. Chromium ставит `mise run install` (отдельно: `pnpm --filter @call-calendar/e2e run install:browser`). Сценарий входит в `mise run check`.

## Git-хуки и CI

- `hk` устанавливает `pre-commit` (линтер и форматтер для изменённых файлов) и `pre-push` (`mise run check`). Установить хуки: `mise exec -- hk install`.
- GitHub Actions запускает `mise run install` и `mise run check` (включая e2e; перед ними ставятся системные зависимости Chromium) на каждый push и pull request — см. `.github/workflows/ci.yml`.

## OpenCode в комментариях

Workflow `.github/workflows/opencode.yml` запускает [OpenCode](https://opencode.ai/docs/github/) прямо на раннере GitHub Actions по команде в комментарии. Агент читает issue или pull request, отвечает в ветке и может предложить изменения. Официальная GitHub-интеграция OpenCode описана в V1-документации; action `anomalyco/opencode/github@latest` устанавливает OpenCode 1.x.

### События и команды

Workflow реагирует только на новые комментарии:

- `issue_comment` — комментарий к issue или pull request;
- `pull_request_review_comment` — комментарий к строке кода в pull request.

Команда должна начинать комментарий или идти после пробела: `/oc ...` или `/opencode ...`. Регистр команд — строчный.

### Кто может запускать

- Только участники с `author_association` `OWNER`, `MEMBER` или `COLLABORATOR`. Окончательную проверку прав `admin`/`write` выполняет сам OpenCode.
- Комментарии ботов игнорируются (`comment.user.type != 'Bot'`).
- Pull request из fork отклоняется до запуска агента: шаг проверки идёт раньше `actions/checkout` и раньше шага с `OPENCODE_API_KEY`, поэтому ключ модели в fork PR не передаётся. Для PR из этого же репозитория источник проверяется через `gh` и `GITHUB_TOKEN`.

### Права и ограничения

- `contents: read` — чтение репозитория.
- `id-token: write` — обмен OIDC-токена на токен GitHub App `opencode-agent`; этот токен OpenCode использует для комментариев и push.
- `issues: write` — комментарии в issue и pull request через `gh`.
- `actions/checkout` выполняется с `persist-credentials: false`.
- `timeout-minutes: 30` ограничивает длительность запуска.
- `concurrency` с ключом по номеру issue или PR: одновременно выполняется не больше одного запуска, новые команды встают в очередь (`cancel-in-progress: false`).
- `external_directory: deny` задан в проектном `opencode.jsonc` и дополнительно передаётся в Actions через `OPENCODE_PERMISSION`. Это запрещает агенту доступ к путям вне репозитория; дублирование в workflow гарантирует правило даже при другом наборе конфигов на раннере. V1-ветка action читает `opencode.jsonc` и накладывает `OPENCODE_PERMISSION` поверх него.

### Скиллы и документация

Перед запуском отдельный шаг проверяет, что на раннере есть проектные скиллы `.agents/skills/to-spec`, `.agents/skills/to-tickets`, `.agents/skills/implement-spec` и каталог `docs/agents/`. OpenCode обнаруживает скиллы в `.agents/skills/<name>/SKILL.md` автоматически.

### Модель и секрет

- Модель: `opencode/deepseek-v4.1-flash` (OpenCode Console, провайдер `opencode`). Модель платная: $0.12 за 1 млн входных токенов, $0.0024 за 1 млн кэшированных входных и $0.48 за 1 млн выходных. Цены — из `https://opencode.ai/inference/v1/models` на 11.12.2026.
- В пространстве **Hexlet Students** у студента личный бюджет $20 в месяц. Запросы из GitHub Actions тратят его так же, как запросы в терминале; остаток виден в Console на вкладке **Overview**.
- Хекслет рекомендует `deepseek-v4.1-flash` для автоматических проверок: она справляется с ревью и стоит заметно дешевле `gpt-5.3-codex`. Если нужно максимальное качество, модель можно заменить на `opencode/gpt-5.3-codex`, но расход бюджета будет выше. Этот workflow запускается только по команде, поэтому каждый запуск всё равно списывается с бюджета.
- Секрет: `OPENCODE_API_KEY`. Ключ создаётся в [OpenCode Console](https://opencode.ai/console): меню аккаунта → **Account** → **Personal API keys** → **Add API key**. В поле **Workspace** выберите **Hexlet Students**, иначе запросы уйдут в личное пространство. Скопируйте ключ (`oc_sk_...`) сразу после создания — он показывается один раз.
- Добавьте ключ в **Settings → Secrets and variables → Actions → New repository secret** с именем `OPENCODE_API_KEY`; в workflow и репозитории ключ не хранится.

Если в логах появилось `429 Policy budget exceeded`, месячный бюджет исчерпан: новый ключ не поможет, нужно дождаться первого числа или обратиться к куратору. `401` означает, что ключ истёк или отозван.

Для стандартной авторизации установите GitHub App [opencode-agent](https://github.com/apps/opencode-agent) на репозиторий. Без него `id-token: write` не обменяется на токен приложения.

Подробности про пространство Hexlet Students, бюджет и ключ для Actions — в [справке Хекслета](https://help.hexlet.io/ai/opencode).

### Где смотреть результаты

- Ответ агента и ссылки на запуск появляются в комментарии к issue или pull request.
- Логи и статус запуска — в **Actions → opencode**.
- Публикация сессий отключена (`share: false`), поэтому ссылка на сессию OpenCode в комментарий не добавляется.

## Автотриаж GitHub Issues

Новые обращения автоматически разбирает отдельный workflow `.github/workflows/opencode-triage.yml`. Он запускается на событие `issues` типа `opened`; комментарии и правки уже открытого обращения новый разбор не запускают.

### Кого пропускает

Workflow не запускает разбор, если:

- автор — бот (`user.type == 'Bot'` или логин заканчивается на `[bot]`);
- автор не доверенный: `author_association` не `OWNER`, `MEMBER` или `COLLABORATOR`;
- на обращении уже есть метка `ready-for-agent`, `ready-for-human` или `wontfix`.

В payload события `opened` метки видны только тогда, когда их передали в том же вызове создания. Подготовленные задачи (`/to-tickets`) создаются сразу с `--label ready-for-agent` в том же вызове — это правило зафиксировано в `docs/agents/issue-tracker.md`. Тогда job пропускается ещё на этапе `if`. Guard с повторным чтением меток остаётся страховкой для ручных и старых сценариев, но не заменяет создание с меткой: он сужает окно гонки, а не убирает его полностью.

### Что делает агент

Агент читает обращение, `AGENTS.md`, `docs/agents/`, глоссарий, ADR и код приложения, проверяет, не реализовано ли запрошенное, и:

- при нехватке информации задаёт конкретные вопросы и ставит `needs-info`;
- при достаточной информации предлагает следующий шаг, ставит одну метку состояния и, если категория очевидна, `bug` или `enhancement`;
- не меняет код, не создаёт ветки, коммиты и pull request, не закрывает issue.

Комментарии агента начинаются с пометки, что это результат AI-триажа.

### Права и ограничения

- **Модель и секрет:** та же модель `opencode/deepseek-v4.1-flash` и тот же секрет `OPENCODE_API_KEY`, что и у workflow комментариев; отдельный ключ не нужен.
- **Авторизация:** `use_github_token: true` — action использует `GITHUB_TOKEN` раннера, а не OIDC-обмен. Поэтому `id-token: write` не нужен; достаточно `contents: read` и `issues: write`. Токен передаётся агенту как `GITHUB_TOKEN` и `GH_TOKEN`; прав на запись в код и создание PR у него нет.
- **Тайм-аут:** проверка меток — 5 минут, разбор — 15 минут.
- **Параллельность:** `concurrency` с группой на репозиторий и `cancel-in-progress: false` — одновременно выполняется не больше одного разбора; запуски, пришедшие во время разбора, ждут, а GitHub хранит только один ожидающий запуск на группу.
- **Ограничения агента:** `external_directory: deny` и `OPENCODE_DISABLE_AUTOUPDATE` передаются так же, как в workflow комментариев; публикация сессий отключена (`share: "false"`).

### Где смотреть результат

- **Issues → нужное обращение:** комментарий агента и выставленные метки.
- **Actions → OpenCode Triage:** логи проверки меток и запуска, пропуски и ошибки.

## Релизы

Релизы автоматизирует [release-please](https://github.com/googleapis/release-please) — см. `.github/workflows/release-please.yml`. Workflow запускается на push в `main` и:

1. разбирает Conventional Commits после начального коммита этого репозитория (`bootstrap-sha` в `release-please-config.json`);
2. открывает или обновляет release PR с новой версией, `CHANGELOG.md` и `.release-please-manifest.json`;
3. после merge release PR создаёт тег `vX.Y.Z` и GitHub Release.

Деплоя и публикации пакетов в процессе нет. Первая версия продолжения — `0.1.0`; до появления первого функционального коммита release PR не создаётся. Пока версия ниже `1.0.0`, ломающие изменения повышают минорную версию, а не мажорную.

В changelog попадают коммиты Conventional Commits:

- `feat:` — новый функционал, повышает минорную версию;
- `fix:` — исправление, повышает патч-версию;
- `perf:` и `revert:` — соответствующие разделы changelog;
- `!` в типе (`feat!:`, `fix!:`) или футер `BREAKING CHANGE:` — ломающее изменение, повышает мажорную версию (до `1.0.0` — минорную).

Служебные типы (`chore:`, `docs:`, `test:`, `ci:`, `refactor:`, `style:`, `build:`) в changelog не попадают, если не помечены как ломающие.

Release PR создаётся от имени `GITHUB_TOKEN`, поэтому другие workflow на нём не запускаются. Чтобы release-please мог открывать PR и навешивать метки, в настройках репозитория должно быть включено **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**. Если нужно, чтобы на release PR запускались проверки, используйте отдельный Personal Access Token вместо `GITHUB_TOKEN`.

---

<details>
<summary>Автоматические тесты Хекслета</summary>

Тесты запускаются на каждый коммит. За запуск отвечает файл `.github/workflows/hexlet-check.yml` — не удаляйте и не переименовывайте ни его, ни репозиторий.

</details>

## О Хекслете

[Хекслет](https://ru.hexlet.io/) — школа программирования: авторские программы обучения с практикой, поддержкой наставников и реальными проектами, которые остаются в резюме. Этот репозиторий — один из таких проектов.
