import { expect, test } from "@playwright/test";

function minskToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Minsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

test("владелец создаёт тип встречи, гость записывается, владелец видит встречу", async ({
  page,
}) => {
  const typeName = "Консультация e2e";
  const guestName = "Анна Петрова";
  const guestContact = "anna@example.com";

  await page.goto("/owner");
  await page.getByLabel("Название").fill(typeName);
  await page.getByLabel("Описание").fill("Разбор вопросов по проекту");
  await page.getByLabel("Длительность, мин").fill("30");
  await page.getByRole("button", { name: "Создать тип встречи" }).click();
  await expect(page.getByRole("status")).toHaveText("Тип встречи создан");

  await page.goto("/booking");
  await page.getByRole("button", { name: new RegExp(typeName) }).click();

  const today = minskToday();
  const enabledDates = await page
    .locator("button[data-date]:not([disabled])")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-date") ?? ""));
  const targetDate = enabledDates.find((date) => date > today);
  expect(targetDate, "в окне записи есть будний день после сегодняшнего").toBeTruthy();
  const dateButton = page.locator(`button[data-date="${targetDate}"]`);
  const alreadySelected = (await dateButton.getAttribute("aria-checked")) === "true";
  const slotsResponse = alreadySelected
    ? null
    : page.waitForResponse((response) => response.url().includes(`/slots?date=${targetDate}`));
  await dateButton.click();
  await slotsResponse;
  await expect(page.getByText("Загружаем свободное время…")).toBeHidden();

  const heading = (await page.locator(".slots-heading").textContent()) ?? "";
  const dateLabel = heading.split(" — ")[0];
  expect(dateLabel).toMatch(/^\S+, \d{2}\.\d{2}\.\d{4}$/);

  const firstSlot = page.locator(".slots-list button").first();
  await expect(firstSlot).toBeVisible();
  const slotTime = (await firstSlot.textContent())?.trim() ?? "";
  expect(slotTime).toMatch(/^\d{2}:\d{2}$/);
  await firstSlot.click();

  await page.getByLabel("Имя").fill(guestName);
  await page.getByLabel("Контакт").fill(guestContact);
  await page.getByRole("button", { name: "Записаться", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Вы записаны" })).toBeVisible();
  const success = page.locator(".success-details");
  await expect(success).toContainText(typeName);
  await expect(success).toContainText(guestName);
  await expect(success).toContainText(guestContact);

  await page.goto("/owner");
  const card = page.getByRole("listitem").filter({ hasText: guestName });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(`${dateLabel}, ${slotTime}–`);
  await expect(card).toContainText("(Europe/Minsk)");
  await expect(card).toContainText(typeName);
  await expect(card).toContainText(guestContact);
});
