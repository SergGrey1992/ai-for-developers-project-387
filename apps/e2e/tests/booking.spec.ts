import { expect, test, type Page } from "@playwright/test";

function minskToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Minsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function createMeetingType(page: Page, typeName: string) {
  await page.goto("/owner");
  await page.getByLabel("Название").fill(typeName);
  await page.getByLabel("Описание").fill("Разбор вопросов по проекту");
  await page.getByLabel("Длительность, мин").fill("30");
  await page.getByRole("button", { name: "Создать тип встречи" }).click();
  await expect(page.getByRole("status")).toHaveText("Тип встречи создан");
}

async function bookMeeting(
  page: Page,
  options: { typeName: string; guestName: string; guestContact: string; guestTopic?: string },
) {
  await page.goto("/booking");
  await page.getByRole("button", { name: new RegExp(options.typeName) }).click();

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

  await page.getByLabel("Имя").fill(options.guestName);
  await page.getByLabel("Контакт").fill(options.guestContact);
  if (options.guestTopic) {
    await page.getByLabel("Тема разговора").fill(options.guestTopic);
  }
  await page.getByRole("button", { name: "Записаться", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Вы записаны" })).toBeVisible();
  return { dateLabel, slotTime };
}

async function expectSuccessDetails(
  page: Page,
  details: { typeName: string; guestName: string; guestContact: string },
) {
  const success = page.locator(".success-details");
  await expect(success).toContainText(details.typeName);
  await expect(success).toContainText(details.guestName);
  await expect(success).toContainText(details.guestContact);
  return success;
}

async function expectOwnerCard(
  page: Page,
  details: {
    typeName: string;
    guestName: string;
    guestContact: string;
    dateLabel: string;
    slotTime: string;
  },
) {
  await page.goto("/owner");
  const card = page.getByRole("listitem").filter({ hasText: details.guestName });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(`${details.dateLabel}, ${details.slotTime}–`);
  await expect(card).toContainText("(Europe/Minsk)");
  await expect(card).toContainText(details.typeName);
  await expect(card).toContainText(details.guestContact);
  return card;
}

test("гость записывается с темой разговора, владелец видит её в предстоящей встрече", async ({
  page,
}) => {
  const typeName = "Консультация e2e";
  const guestName = "Анна Петрова";
  const guestContact = "anna@example.com";
  const guestTopic = "Вопрос по оплате";

  await createMeetingType(page, typeName);
  const { dateLabel, slotTime } = await bookMeeting(page, {
    typeName,
    guestName,
    guestContact,
    guestTopic,
  });

  const success = await expectSuccessDetails(page, { typeName, guestName, guestContact });
  await expect(success).toContainText("Тема разговора");
  await expect(success).toContainText(guestTopic);

  const card = await expectOwnerCard(page, {
    typeName,
    guestName,
    guestContact,
    dateLabel,
    slotTime,
  });
  await expect(card).toContainText(`Тема разговора: ${guestTopic}`);
});

test("гость записывается без темы разговора: пустая тема не показывается", async ({ page }) => {
  const typeName = "Консультация без темы e2e";
  const guestName = "Борис Сидоров";
  const guestContact = "boris@example.com";

  await createMeetingType(page, typeName);
  const { dateLabel, slotTime } = await bookMeeting(page, {
    typeName,
    guestName,
    guestContact,
  });

  const success = await expectSuccessDetails(page, { typeName, guestName, guestContact });
  await expect(success).not.toContainText("Тема разговора");

  const card = await expectOwnerCard(page, {
    typeName,
    guestName,
    guestContact,
    dateLabel,
    slotTime,
  });
  await expect(card).not.toContainText("Тема разговора");
});
