import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import { fetchMeetingTypes, fetchSlots } from "./api/booking";
import { App } from "./App";

vi.mock("./api/booking");

const fetchMeetingTypesMock = vi.mocked(fetchMeetingTypes);
const fetchSlotsMock = vi.mocked(fetchSlots);

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMeetingTypesMock.mockReset();
  fetchSlotsMock.mockReset();
  fetchMeetingTypesMock.mockResolvedValue([]);
});

it("главная рассказывает о сервисе и ведёт на запись", () => {
  renderAt("/");

  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "Запишитесь на звонок в удобное время",
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Возможности" })).toBeInTheDocument();
  expect(screen.getByText("Типы встреч")).toBeInTheDocument();
  expect(screen.getByText("Свободное время на 14 дней")).toBeInTheDocument();
  expect(screen.getByText("Без регистрации")).toBeInTheDocument();

  const bookLinks = screen.getAllByRole("link", { name: "Записаться" });
  expect(bookLinks).toHaveLength(3);
  for (const link of bookLinks) {
    expect(link).toHaveAttribute("href", "/booking");
  }
  expect(screen.getByRole("link", { name: "Админка" })).toHaveAttribute("href", "/owner");
});

it("по кнопке «Записаться» открывается страница записи", async () => {
  renderAt("/");

  fireEvent.click(screen.getAllByRole("link", { name: "Записаться" })[0]!);

  expect(screen.getByRole("heading", { level: 1, name: "Запись на звонок" })).toBeInTheDocument();
  expect(await screen.findByText("Типов встреч пока нет. Загляните позже.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "На главную" })).toHaveAttribute("href", "/");
});

it("кнопка «Админка» ведёт на страницу владельца", () => {
  renderAt("/");

  expect(screen.getByRole("link", { name: "Админка" })).toHaveAttribute("href", "/owner");
});
