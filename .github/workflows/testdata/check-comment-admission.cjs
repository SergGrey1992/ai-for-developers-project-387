const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

// Execute the actual run-name expression with the GitHub expression functions
// used here. In GitHub string literals, backslashes are literal characters.
const expression = readFileSync(process.argv[2], "utf8").trim();
assert.match(expression, /^\$\{\{.*\}\}$/s);
const javascript = expression
  .slice(3, -2)
  .replace(/'((?:[^']|'')*)'/g, (_, value) => JSON.stringify(value.replaceAll("''", "'")));
const runName = new Function(
  "github",
  "format",
  "fromJSON",
  "contains",
  "startsWith",
  "return (" + javascript + ")",
);
const format = (template, ...values) => template.replace(/\{(\d+)\}/g, (_, index) => values[index]);
const contains = (value, query) =>
  Array.isArray(value)
    ? value.some((item) => item.toLowerCase() === query.toLowerCase())
    : value.toLowerCase().includes(query.toLowerCase());
const startsWith = (value, prefix) => value.toLowerCase().startsWith(prefix.toLowerCase());

const repository = "owner/repo";
const footer = "\n\n[github run](/owner/repo/actions/runs/123456)";
const marker = "<!-- opencode-agent-reply -->";
const cases = [
  ["обычное сообщение", "Посмотрю описание вечером.", "ignored"],
  ["команда внутри сообщения", "Позже напишу /oc проверь код", "ignored"],
  ["команда начинается с новой строки", "Подсказка\n/oc проверь код", "ignored"],
  ["команда начинается после пробела", " /oc проверь код", "ignored"],
  ["похожее слово", "/octopus", "ignored"],
  ["знак без разделителя", "/oc: проверь код", "ignored"],
  ["отдельная команда", "/oc", "admitted"],
  ["аргумент после пробела", "/oc проверь код", "admitted"],
  ["длинная команда", "/opencode", "admitted"],
  ["аргумент после табуляции", "/opencode\tпроверь код", "admitted"],
  ["аргумент после переноса", "/oc\nпроверь код", "admitted"],
  ["аргумент после CRLF", "/opencode\r\nпроверь код", "admitted"],
  ["команда прописными", "/OC проверь код", "admitted"],
  ["ответ с командой в начале", "/oc проверь код" + footer, "ignored"],
  [
    "ответ с командой в середине",
    "Для проверки используйте /oc, результат ниже." + footer,
    "ignored",
  ],
  ["ответ заканчивается командой", "Рекомендация\n/oc" + footer, "ignored"],
  ["ошибка агента с командой", "/opencode\nОшибка:" + footer, "ignored"],
  ["явная метка перед командой", marker + "\n/oc", "ignored"],
  ["явная метка после команды", "/oc\nРезультат\n" + marker, "ignored"],
  ["бот написал команду", "/oc", "ignored", "Bot"],
  ["внешний автор написал команду", "/oc", "ignored", "User", "NONE"],
];

for (const [label, body, expected, type = "User", author_association = "OWNER"] of cases) {
  const github = {
    repository,
    event: {
      pull_request: {},
      issue: { number: 42 },
      comment: { id: 420, body, user: { type }, author_association },
    },
  };
  assert.equal(
    runName(github, format, JSON.parse, contains, startsWith),
    "oc:v1 #42 comment:420 " + expected,
    label,
  );
}

console.log("PASS: фильтр комментариев, сценариев: " + cases.length);
