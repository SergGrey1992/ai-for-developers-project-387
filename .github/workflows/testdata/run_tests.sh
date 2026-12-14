#!/usr/bin/env bash
# Локальные тесты подсчёта бюджета /oc по истории opencode.yml.
#
# Извлекает РЕАЛЬНЫЙ `run:` блок шага `gate` прямо из текущего
# .github/workflows/opencode.yml (а не копию) и выполняет его с подменённым
# `gh` (fake_gh.py), отвечающим по fixture-JSON. Не требует сети, токенов и
# не вызывает модель. Запуск: `bash .github/workflows/testdata/run_tests.sh`
# из корня репозитория. Требует ruby, python3 и mise (для Node.js).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

ruby -ryaml -e '
  wf = YAML.respond_to?(:unsafe_load_file) ? YAML.unsafe_load_file(ARGV[0]) : YAML.load_file(ARGV[0])
  admission = wf.fetch("jobs").fetch("admission").fetch("steps").first
  abort "run-name and admission must reuse the same expression" unless wf.fetch("run-name") == admission.fetch("env").fetch("RUN_NAME")
  model = "deepseek/deepseek-flash"
  secret = "${{ secrets.DEEPSEEK_API_KEY }}"
  command_step = wf.fetch("jobs").fetch("agent").fetch("steps").find { |s| s["id"] == "model" }
  review_wf = YAML.respond_to?(:unsafe_load_file) ? YAML.unsafe_load_file(ARGV[5]) : YAML.load_file(ARGV[5])
  review_step = review_wf.fetch("jobs").fetch("review").fetch("steps").find { |s| s["id"] == "review" }
  [command_step, review_step].each do |step|
    env = step.fetch("env")
    abort "expected only the direct DeepSeek key" unless env["DEEPSEEK_API_KEY"] == secret && !env.key?("OPENCODE_API_KEY")
  end
  abort "expected the DeepSeek model for /oc" unless command_step.fetch("run").include?("--model #{model}")
  abort "expected the DeepSeek model for review" unless review_step.fetch("run").match?(/--model #{Regexp.escape(model)}\s/)
  puts "PASS: команды и авторевью используют прямой провайдер DeepSeek"
  step = wf.fetch("jobs").fetch("opencode").fetch("steps").find { |s| s["id"] == "gate" }
  File.write(ARGV[1], step.fetch("run"))
  File.write(ARGV[2], admission.fetch("run"))
  File.write(ARGV[3], wf.fetch("run-name"))
  report = wf.fetch("jobs").fetch("report")
  abort "unexpected report permissions" unless report.fetch("permissions") == {"issues" => "write", "pull-requests" => "write"}
  writers = wf.fetch("jobs").select { |_, job| job.fetch("permissions", {})["pull-requests"] == "write" }.keys
  abort "unexpected GitHub token writers" unless writers.sort == ["publish-issue", "report"]
  agent = wf.fetch("jobs").fetch("agent")
  abort "agent may not access GitHub write or Actions permissions" unless agent["permissions"] == {"contents" => "read"}
  abort "unexpected agent secret" unless agent.to_s.scan(/secrets\.([A-Z_]+)/).flatten == ["DEEPSEEK_API_KEY"]
  branch = wf.fetch("jobs").fetch("publish-pr")
  abort "unexpected branch publisher secret" unless branch.to_s.scan(/secrets\.([A-Z_]+)/).flatten == ["AGENT_GITHUB_TOKEN"]
  operation = wf.fetch("jobs").fetch("opencode").fetch("steps").find { |s| s["id"] == "operation" }
  File.write(ARGV[6], operation.fetch("run"))
  abort "report must use only GITHUB_TOKEN" unless report.to_s.scan(/secrets\.([A-Z_]+)/).flatten == ["GITHUB_TOKEN"]
  File.write(ARGV[4], report.fetch("steps").first.fetch("run"))
' "$ROOT/.github/workflows/opencode.yml" "$TMP/gate.sh" "$TMP/admission.sh" "$TMP/run-name.txt" "$TMP/report.sh" "$ROOT/.github/workflows/opencode-review.yml" "$TMP/operation.sh"

mise exec -- node "$SCRIPT_DIR/check-comment-admission.cjs" "$TMP/run-name.txt"

mkdir -p "$TMP/bin"
cat > "$TMP/bin/gh" <<EOF
#!/usr/bin/env bash
exec python3 "$SCRIPT_DIR/fake_gh.py" "\$@"
EOF
chmod +x "$TMP/bin/gh"

pass=0
fail=0

run_case() {
  local label="$1" fixture="$2" run_id="$3" attempt="$4" has_token="${5:-true}" \
    expect_allowed="$6" expect_status="$7" expect_attempt="${8:-}"

  : > "$TMP/comments.log"
  : > "$TMP/out"
  FIXTURE="$fixture" COMMENTS_LOG="$TMP/comments.log" \
    PATH="$TMP/bin:$PATH" \
    GITHUB_OUTPUT="$TMP/out" RUNNER_TEMP="$TMP" \
    GITHUB_RUN_ID="$run_id" GITHUB_RUN_ATTEMPT="$attempt" \
    GH_TOKEN=dummy REPO=owner/repo EVENT_NAME=issue_comment \
    ISSUE_NUMBER=42 PR_NUMBER= ISSUE_IS_PR="${9:-true}" HAS_ISSUES_TOKEN="$has_token" \
    bash "$TMP/gate.sh" > "$TMP/stdout" 2>&1 || true

  local allowed status attempt_out ok=1
  allowed=$(grep -oE '^allowed=.*' "$TMP/out" | cut -d= -f2 || echo "")
  status=$(grep -oE '^status=.*' "$TMP/out" | cut -d= -f2 || echo "")
  attempt_out=$(grep -oE '^attempt=.*' "$TMP/out" | cut -d= -f2 || echo "")

  [ "$allowed" = "$expect_allowed" ] || ok=0
  [ "$status" = "$expect_status" ] || ok=0
  [ "$attempt_out" = "$expect_attempt" ] || ok=0

  if [ "$ok" = "1" ]; then
    echo "PASS: $label (allowed=$allowed status=$status attempt=$attempt_out)"
    pass=$((pass + 1))
  else
    echo "FAIL: $label"
    echo "  expected allowed=$expect_allowed status=$expect_status attempt=${expect_attempt:-<empty>}"
    echo "  got      allowed=$allowed status=$status attempt=$attempt_out"
    echo "  --- stdout ---"
    sed 's/^/  /' "$TMP/stdout"
    fail=$((fail + 1))
  fi
}

# Проверяем сам Bash задания admission, включая обработку незнакомого имени.
for expected in admitted ignored; do
  : > "$TMP/admission-out"
  RUN_NAME="oc:v1 #42 comment:420 $expected" GITHUB_OUTPUT="$TMP/admission-out" bash "$TMP/admission.sh"
  case "$expected" in
    admitted) test "$(cat "$TMP/admission-out")" = "admitted=true" ;;
    ignored) test "$(cat "$TMP/admission-out")" = "admitted=false" ;;
  esac
done
: > "$TMP/admission-out"
if RUN_NAME="oc #42" GITHUB_OUTPUT="$TMP/admission-out" bash "$TMP/admission.sh" > "$TMP/admission-error"; then
  echo "FAIL: неизвестное имя не должно разрешать допуск" >&2
  exit 1
fi
test ! -s "$TMP/admission-out"
echo "PASS: скрипт admission различает допуск, пропуск и неизвестное имя"

### 1. Три успешных попытки подряд, затем лимит -------------------------------
cat > "$TMP/f-basic.json" <<'JSON'
{
  "runs": [
    {"id": 1, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]},
    {"id": 2, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]}
  ]
}
JSON
run_case "2 прошлых успешных попытки -> разрешена 3-я" "$TMP/f-basic.json" 999 1 true true allowed 3

cat > "$TMP/f-three.json" <<'JSON'
{
  "runs": [
    {"id": 1, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]},
    {"id": 2, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]},
    {"id": 3, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]}
  ]
}
JSON
run_case "3 прошлых попытки -> 4-я лимит исчерпан" "$TMP/f-three.json" 999 1 true false limit_exhausted 3

### 2. Не умножаем на run_attempt: разные попытки одного run по-разному --------
cat > "$TMP/f-mixed-attempts.json" <<'JSON'
{
  "runs": [
    {
      "id": 5, "run_attempt": 3, "display_title": "oc:v1 #42 comment:420 admitted",
      "attempts": [
        {"status":"completed","conclusion":"cancelled"},
        {"status":"completed","conclusion":"success"},
        {"status":"completed","conclusion":"failure"}
      ]
    }
  ]
}
JSON
run_case "3 попытки одного run, ни одна не skipped -> лимит исчерпан" "$TMP/f-mixed-attempts.json" 999 1 true false limit_exhausted 3

cat > "$TMP/f-skipped-attempt.json" <<'JSON'
{
  "runs": [
    {
      "id": 6, "run_attempt": 2, "display_title": "oc:v1 #42 comment:420 admitted",
      "attempts": [
        {"status":"completed","conclusion":"skipped"},
        {"status":"completed","conclusion":"success"}
      ]
    }
  ]
}
JSON
run_case "admitted с пропущенным job -> противоречивые данные, infra" "$TMP/f-skipped-attempt.json" 999 1 true false infra

### 3. Отмена с записью job и без неё -----------------------------------------
cat > "$TMP/f-cancel-queued.json" <<'JSON'
{
  "runs": [
    {"id": 7, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"cancelled"}]}
  ]
}
JSON
run_case "отменённый run с job opencode считается" "$TMP/f-cancel-queued.json" 999 1 true true allowed 2

# Форма ответа 387/actions/runs/49130355423/attempts/1/jobs.
cat > "$TMP/f-cancel-queued-no-jobs.json" <<'JSON'
{
  "runs": [
    {
      "id": 49130355423,
      "run_attempt": 1,
      "display_title": "oc:v1 #42 comment:4904897192 admitted",
      "event": "pull_request_review_comment",
      "status": "completed",
      "conclusion": "cancelled",
      "attempts": [
        {"status": "completed", "conclusion": "cancelled",
         "jobs_response": {"total_count": 0, "jobs": []}}
      ]
    }
  ]
}
JSON
run_case "admitted, completed/cancelled без jobs -> учитывается одна попытка" "$TMP/f-cancel-queued-no-jobs.json" 999 1 true true allowed 2

sed 's/ admitted"/ ignored"/' "$TMP/f-cancel-queued-no-jobs.json" > "$TMP/f-cancel-ignored.json"
run_case "ignored, completed/cancelled без jobs -> не учитывается" "$TMP/f-cancel-ignored.json" 999 1 true true allowed 1

sed 's/oc:v1 #42 comment:4904897192 admitted/oc #42/' "$TMP/f-cancel-queued-no-jobs.json" > "$TMP/f-cancel-legacy.json"
run_case "старая запись без подтверждения допуска -> infra" "$TMP/f-cancel-legacy.json" 999 1 true false infra

sed 's/oc:v1 #42 comment:4904897192 admitted/oc:v2 #42 comment:4904897192 admitted/' "$TMP/f-cancel-queued-no-jobs.json" > "$TMP/f-cancel-unknown.json"
run_case "неизвестная версия признака допуска -> infra" "$TMP/f-cancel-unknown.json" 999 1 true false infra

sed 's/"conclusion": "cancelled",$/"conclusion": "success",/' "$TMP/f-cancel-queued-no-jobs.json" > "$TMP/f-empty-jobs-success.json"
run_case "пустой jobs при completed/success -> infra" "$TMP/f-empty-jobs-success.json" 999 1 true false infra

cat > "$TMP/f-cancel-rerun.json" <<'JSON'
{
  "runs": [
    {
      "id": 999, "run_attempt": 2, "display_title": "oc:v1 #42 comment:420 admitted",
      "status": "in_progress", "conclusion": null,
      "attempts": [
        {"status": "completed", "conclusion": "cancelled",
         "jobs_response": {"total_count": 0, "jobs": []}}
      ]
    }
  ]
}
JSON
run_case "re-run учитывает прошлую отмену того же запуска без jobs" "$TMP/f-cancel-rerun.json" 999 2 true true allowed 2

### 4. Незавершённый (ещё выполняющийся) чужой run -> infra --------------------
cat > "$TMP/f-unfinished.json" <<'JSON'
{
  "runs": [
    {"id": 8, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"in_progress","conclusion":null}]}
  ]
}
JSON
run_case "незавершённый чужой run -> infra, модель не вызывается" "$TMP/f-unfinished.json" 999 1 true false infra

### 5. Недоступность API (список запусков) -> infra ---------------------------
cat > "$TMP/f-api-down.json" <<'JSON'
{ "api_down": true, "runs": [] }
JSON
run_case "API недоступен (список запусков) -> infra" "$TMP/f-api-down.json" 999 1 true false infra

### 6. Недоступность API (jobs конкретной попытки) -> infra --------------------
cat > "$TMP/f-jobs-api-down.json" <<'JSON'
{
  "runs": [
    {"id": 9, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]}
  ],
  "jobs_api_down_for": [9]
}
JSON
run_case "API недоступен (jobs конкретного run) -> infra" "$TMP/f-jobs-api-down.json" 999 1 true false infra

### 7. Обычный re-run ТЕКУЩЕГО запуска: учитываем прошлые попытки СЕБЯ --------
cat > "$TMP/f-self-rerun.json" <<'JSON'
{
  "runs": [
    {
      "id": 999, "run_attempt": 2, "display_title": "oc:v1 #42 comment:420 admitted",
      "attempts": [
        {"status":"completed","conclusion":"failure"},
        {"status":"queued","conclusion":null}
      ]
    },
    {"id": 10, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]}
  ]
}
JSON
run_case "re-run текущего запуска учитывает свою 1-ю попытку" "$TMP/f-self-rerun.json" 999 2 true true allowed 3

### 8. Re-run failed jobs — тот же механизм: это снова новая попытка того же run_id
cat > "$TMP/f-rerun-failed.json" <<'JSON'
{
  "runs": [
    {
      "id": 999, "run_attempt": 3, "display_title": "oc:v1 #42 comment:420 admitted",
      "attempts": [
        {"status":"completed","conclusion":"failure"},
        {"status":"completed","conclusion":"timed_out"}
      ]
    }
  ]
}
JSON
run_case "Re-run failed jobs дважды -> 3-я попытка видит 2 прошлые" "$TMP/f-rerun-failed.json" 999 3 true true allowed 3

### 9. Разные PR не пересекаются -----------------------------------------------
cat > "$TMP/f-other-pr.json" <<'JSON'
{
  "runs": [
    {"id": 1, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]},
    {"id": 2, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]},
    {"id": 3, "run_attempt": 5, "display_title": "oc:v1 #99 comment:990 admitted", "attempts": [
      {"status":"completed","conclusion":"success"},
      {"status":"completed","conclusion":"success"},
      {"status":"completed","conclusion":"success"},
      {"status":"completed","conclusion":"success"},
      {"status":"completed","conclusion":"success"}
    ]}
  ]
}
JSON
run_case "runs другого PR (#99) не учитываются для #42" "$TMP/f-other-pr.json" 999 1 true true allowed 3

### 10. Шумные (пропущенные) комментарии не расходуют бюджет -------------------
cat > "$TMP/f-noise.json" <<'JSON'
{
  "runs": [
    {"id": 1, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 ignored", "attempts": [{"status":"completed","conclusion":"skipped"}]},
    {"id": 2, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 ignored", "attempts": [{"status":"completed","conclusion":"skipped"}]},
    {"id": 3, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 ignored", "attempts": [{"status":"completed","conclusion":"skipped"}]},
    {"id": 4, "run_attempt": 1, "display_title": "oc:v1 #42 comment:420 admitted", "attempts": [{"status":"completed","conclusion":"success"}]}
  ]
}
JSON
run_case "много skipped-шума + 1 настоящая попытка -> 2-я разрешена" "$TMP/f-noise.json" 999 1 true true allowed 2

### 11. Issue (не PR) — лимит не применяется -----------------------------------
: > "$TMP/out"
FIXTURE="$TMP/f-basic.json" COMMENTS_LOG="$TMP/comments.log" PATH="$TMP/bin:$PATH" \
  GITHUB_OUTPUT="$TMP/out" RUNNER_TEMP="$TMP" GITHUB_RUN_ID=999 GITHUB_RUN_ATTEMPT=1 \
  GH_TOKEN=dummy REPO=owner/repo EVENT_NAME=issue_comment \
  ISSUE_NUMBER=42 PR_NUMBER= ISSUE_IS_PR=false HAS_ISSUES_TOKEN=true \
  bash "$TMP/gate.sh" > "$TMP/stdout" 2>&1 || true
allowed=$(grep -oE '^allowed=.*' "$TMP/out" | cut -d= -f2 || echo "")
status=$(grep -oE '^status=.*' "$TMP/out" | cut -d= -f2 || echo "")
if [ "$allowed" = "true" ] && [ "$status" = "not_pr" ]; then
  echo "PASS: обычный issue пропускает лимит (allowed=$allowed status=$status)"
  pass=$((pass + 1))
else
  echo "FAIL: обычный issue должен пропускать лимит (got allowed=$allowed status=$status)"
  fail=$((fail + 1))
fi

### 12. Операция и наличие ключей проверяются до запуска агента
check_operation() {
  : > "$TMP/operation-out"
  COMMENT="$1" HAS_MODEL_KEY="$2" HAS_BRANCH_TOKEN="$3" IS_PR="$4" GITHUB_RUN_ATTEMPT="$5" \
    HEAD_SHA=0123456789abcdef0123456789abcdef01234567 GITHUB_OUTPUT="$TMP/operation-out" bash "$TMP/operation.sh"
  grep -Fxq "mode=$6" "$TMP/operation-out"
  grep -Fxq "status=$7" "$TMP/operation-out"
}
check_operation '/oc прочитай файл' true false true 1 comment allowed
check_operation '/oc прочитай файл' false false true 1 comment infra
check_operation '/oc create-issue опиши задачу' true false false 1 create-issue allowed
check_operation '/oc create-issue опиши задачу' true false false 2 create-issue publication_unavailable
check_operation '/oc create-pr реализуй' true false false 1 create-pr publication_unavailable
check_operation '/oc create-pr реализуй' true true true 1 create-pr publication_unavailable
check_operation '/oc create-pr реализуй' true true false 1 create-pr allowed
check_operation '/oc to-spec' true true false 1 comment skill_unsupported
check_operation '/opencode /to-tickets' true true false 1 comment skill_unsupported
check_operation '/oc implement-spec' true true true 1 comment skill_unsupported
echo "PASS: 10 сценариев выбора операции и проверки ключей"

for is_pr in false true; do
  for status in infra timeout agent_failed; do
    : > "$TMP/comments.log"
    PATH="$TMP/bin:$PATH" FIXTURE="$TMP/f-basic.json" RUNNER_TEMP="$TMP" COMMENTS_LOG="$TMP/comments.log" \
      NUMBER=42 IS_PR="$is_pr" STATUS="$status" HEAD_SHA='' ATTEMPT='' \
      REPO=owner/repo RUN_URL=https://github.example/run/999 bash "$TMP/report.sh" > "$TMP/report-out"
    grep -Fxq 'https://github.example/comment' "$TMP/report-out"
    cmp "$TMP/comment.md" "$TMP/comments.log"
    grep -Fxq '<!-- opencode-agent-reply -->' "$TMP/comment.md"
    if [ "$is_pr" = true ]; then
      grep -q 'учитывается в бюджете' "$TMP/comment.md"
    elif grep -q 'бюджет' "$TMP/comment.md"; then
      echo "FAIL: отчёт обычного issue содержит бюджет PR ($status)" >&2
      exit 1
    fi
  done
done
echo "PASS: статусные комментарии идут через REST, сообщения о бюджете ограничены PR"

: > "$TMP/comments.log"
PATH="$TMP/bin:$PATH" FIXTURE="$TMP/f-basic.json" RUNNER_TEMP="$TMP" COMMENTS_LOG="$TMP/comments.log" \
  NUMBER=42 IS_PR=true STATUS=limit_exhausted HEAD_SHA=deadbeef ATTEMPT=3 \
  REPO=owner/repo RUN_URL=https://github.example/run/999/attempts/1 bash "$TMP/report.sh" > "$TMP/report-out"
grep -Fxq 'https://github.example/comment' "$TMP/report-out"
grep -Fxq '### Лимит попыток /oc исчерпан' "$TMP/comments.log"
grep -Fxq -- '- Head SHA: `deadbeef`' "$TMP/comments.log"
grep -Fxq -- '- [Логи запуска](https://github.example/run/999/attempts/1)' "$TMP/comments.log"
echo "PASS: REST-комментарий об исчерпании лимита содержит SHA и ссылку на попытку"


echo
echo "=== ИТОГО: $pass пройдено, $fail провалено ==="
[ "$fail" -eq 0 ]

PYTHONDONTWRITEBYTECODE=1 python3 "$SCRIPT_DIR/test-opencode-result.py"
