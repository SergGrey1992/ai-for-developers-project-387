import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Meeting, MeetingType } from "@call-calendar/sdk";
import { addMeetingType, fetchMeetingTypes, fetchUpcomingMeetings } from "../api/meetingTypes";
import { OwnerPage } from "./OwnerPage";

vi.mock("../api/meetingTypes");

const fetchMeetingTypesMock = vi.mocked(fetchMeetingTypes);
const addMeetingTypeMock = vi.mocked(addMeetingType);
const fetchUpcomingMeetingsMock = vi.mocked(fetchUpcomingMeetings);

const meeting: Meeting = {
  id: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  meetingTypeId: "0f8a6c1e-4d1b-4c1d-9f3e-5a7b8c9d0e1f",
  meetingTypeName: "Звонок 30 минут",
  startAt: "2026-12-04T10:00:00+03:00",
  endAt: "2026-12-04T10:30:00+03:00",
  durationMinutes: 30,
  guestName: "Анна Иванова",
  guestContact: "@anna",
};

const NO_MEETINGS = "Предстоящих встреч пока нет.";

const meetingType: MeetingType = {
  id: "0f8a6c1e-4d1b-4c1d-9f3e-5a7b8c9d0e1f",
  name: "Звонок 30 минут",
  description: "Короткий звонок",
  durationMinutes: 30,
};

function renderOwnerPage() {
  render(
    <MemoryRouter initialEntries={["/owner"]}>
      <OwnerPage />
    </MemoryRouter>,
  );
}

function fillForm(values: { name: string; description: string; durationMinutes: string }) {
  fireEvent.change(screen.getByLabelText("Название"), { target: { value: values.name } });
  fireEvent.change(screen.getByLabelText("Описание"), {
    target: { value: values.description },
  });
  fireEvent.change(screen.getByLabelText("Длительность, мин"), {
    target: { value: values.durationMinutes },
  });
}

beforeEach(() => {
  fetchMeetingTypesMock.mockReset();
  addMeetingTypeMock.mockReset();
  fetchUpcomingMeetingsMock.mockReset();
  fetchUpcomingMeetingsMock.mockResolvedValue([]);
});

describe("страница владельца", () => {
  it("показывает форму и пустое состояние после загрузки", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);

    renderOwnerPage();

    expect(screen.getByRole("heading", { name: "Календарь владельца" })).toBeInTheDocument();
    expect(screen.getByLabelText("Название")).toBeInTheDocument();
    expect(screen.getByLabelText("Описание")).toBeInTheDocument();
    expect(screen.getByLabelText("Длительность, мин")).toBeInTheDocument();

    expect(
      await screen.findByText("Типов встреч пока нет. Создайте первый тип встречи."),
    ).toBeInTheDocument();
  });

  it("показывает состояние загрузки, пока типы встреч не загружены", async () => {
    let resolveFetch: (types: MeetingType[]) => void = () => {};
    fetchMeetingTypesMock.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    renderOwnerPage();

    expect(screen.getByText("Загружаем типы встреч…")).toBeInTheDocument();
    expect(
      screen.queryByText("Типов встреч пока нет. Создайте первый тип встречи."),
    ).not.toBeInTheDocument();

    resolveFetch([]);
    expect(
      await screen.findByText("Типов встреч пока нет. Создайте первый тип встречи."),
    ).toBeInTheDocument();
  });

  it("показывает ошибку загрузки и повторяет запрос", async () => {
    fetchMeetingTypesMock
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce([]);

    renderOwnerPage();

    expect(await screen.findByText("Не удалось загрузить типы встреч.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(
      await screen.findByText("Типов встреч пока нет. Создайте первый тип встречи."),
    ).toBeInTheDocument();
    expect(fetchMeetingTypesMock).toHaveBeenCalledTimes(2);
  });

  it("создаёт тип встречи, показывает успех, очищает форму и ставит новый тип первым", async () => {
    fetchMeetingTypesMock.mockResolvedValue([meetingType]);
    addMeetingTypeMock.mockResolvedValue({
      ...meetingType,
      id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
      name: "Новый тип",
    });

    renderOwnerPage();
    await screen.findByText("Звонок 30 минут");

    fillForm({ name: "  Новый тип  ", description: "Описание", durationMinutes: "45" });
    fireEvent.click(screen.getByRole("button", { name: "Создать тип встречи" }));

    expect(await screen.findByText("Тип встречи создан")).toBeInTheDocument();
    expect(addMeetingTypeMock).toHaveBeenCalledWith({
      name: "Новый тип",
      description: "Описание",
      durationMinutes: 45,
    });
    expect((screen.getByLabelText("Название") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Описание") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText("Длительность, мин") as HTMLInputElement).value).toBe("");

    const items = within(screen.getByRole("region", { name: "Типы встреч" })).getAllByRole(
      "listitem",
    );
    expect(items[0]).toHaveTextContent("Новый тип");
    expect(items[1]).toHaveTextContent("Звонок 30 минут");
  });

  it("после создания типа не скрывает ошибку загрузки списка", async () => {
    fetchMeetingTypesMock.mockRejectedValue(new Error("Сеть недоступна"));
    addMeetingTypeMock.mockResolvedValue(meetingType);

    renderOwnerPage();
    await screen.findByText("Не удалось загрузить типы встреч.");

    fillForm({ name: "Звонок", description: "Описание", durationMinutes: "30" });
    fireEvent.click(screen.getByRole("button", { name: "Создать тип встречи" }));

    expect(await screen.findByText("Тип встречи создан")).toBeInTheDocument();
    expect(screen.getByText("Не удалось загрузить типы встреч.")).toBeInTheDocument();
  });

  it("показывает ошибку создания и сохраняет введённые данные", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    addMeetingTypeMock.mockRejectedValue(new Error("Сервер недоступен"));

    renderOwnerPage();
    await screen.findByText("Типов встреч пока нет. Создайте первый тип встречи.");

    fillForm({ name: "Звонок", description: "Описание", durationMinutes: "30" });
    fireEvent.click(screen.getByRole("button", { name: "Создать тип встречи" }));

    expect(
      await screen.findByText("Не удалось создать тип встречи. Попробуйте ещё раз."),
    ).toBeInTheDocument();
    expect((screen.getByLabelText("Название") as HTMLInputElement).value).toBe("Звонок");
    expect((screen.getByLabelText("Описание") as HTMLTextAreaElement).value).toBe("Описание");
    expect((screen.getByLabelText("Длительность, мин") as HTMLInputElement).value).toBe("30");
  });

  it("не отправляет форму с пустыми полями и подсвечивает ошибки", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);

    renderOwnerPage();
    await screen.findByText("Типов встреч пока нет. Создайте первый тип встречи.");

    fireEvent.change(screen.getByLabelText("Название"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Создать тип встречи" }));

    expect(await screen.findByText("Укажите название типа встречи.")).toBeInTheDocument();
    expect(screen.getByText("Укажите описание типа встречи.")).toBeInTheDocument();
    expect(screen.getByText("Укажите длительность от 1 до 540 минут.")).toBeInTheDocument();
    expect(addMeetingTypeMock).not.toHaveBeenCalled();
  });

  it("отключает кнопку на время создания", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    let resolveCreate: (type: MeetingType) => void = () => {};
    addMeetingTypeMock.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );

    renderOwnerPage();
    await screen.findByText("Типов встреч пока нет. Создайте первый тип встречи.");
    fillForm({ name: "Звонок", description: "Описание", durationMinutes: "30" });

    fireEvent.click(screen.getByRole("button", { name: "Создать тип встречи" }));

    const pendingButton = screen.getByRole("button", { name: "Создаём…" });
    expect(pendingButton).toBeDisabled();

    resolveCreate({ ...meetingType, name: "Звонок" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Создать тип встречи" })).not.toBeDisabled(),
    );
  });

  it("показывает предстоящую встречу: дата, тип, длительность, имя и контакт гостя", async () => {
    fetchMeetingTypesMock.mockResolvedValue([meetingType]);
    fetchUpcomingMeetingsMock.mockResolvedValue([meeting]);

    renderOwnerPage();

    const section = screen.getByRole("region", { name: "Предстоящие встречи" });
    const item = await within(section).findByRole("listitem");
    expect(item).toHaveTextContent("Пт, 04.12.2026, 10:00–10:30 (Europe/Minsk)");
    expect(item).toHaveTextContent("Звонок 30 минут");
    expect(item).toHaveTextContent("30 мин");
    expect(item).toHaveTextContent("Анна Иванова");
    expect(item).toHaveTextContent("@anna");
    expect(item).not.toHaveTextContent("Тема разговора");
    expect(screen.queryByText(NO_MEETINGS)).not.toBeInTheDocument();
  });

  it("показывает тему разговора в карточке встречи, если она указана", async () => {
    fetchMeetingTypesMock.mockResolvedValue([meetingType]);
    fetchUpcomingMeetingsMock.mockResolvedValue([
      { ...meeting, guestTopic: "Вопрос по оплате" },
    ]);

    renderOwnerPage();

    const section = screen.getByRole("region", { name: "Предстоящие встречи" });
    const item = await within(section).findByRole("listitem");
    expect(item).toHaveTextContent("Тема разговора: Вопрос по оплате");
    expect(item).toHaveTextContent("Анна Иванова");
    expect(item).toHaveTextContent("@anna");
  });

  it("не показывает пустую тему разговора в карточке без темы", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    fetchUpcomingMeetingsMock.mockResolvedValue([meeting]);

    renderOwnerPage();

    const section = screen.getByRole("region", { name: "Предстоящие встречи" });
    const item = await within(section).findByRole("listitem");
    expect(item).not.toHaveTextContent("Тема разговора");
    expect(item).toHaveTextContent("Анна Иванова");
  });

  it("сохраняет порядок встреч, полученный от API", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    fetchUpcomingMeetingsMock.mockResolvedValue([
      meeting,
      { ...meeting, id: "2", guestName: "Борис", startAt: "2026-12-07T12:00:00+03:00" },
    ]);

    renderOwnerPage();

    const section = screen.getByRole("region", { name: "Предстоящие встречи" });
    const items = await within(section).findAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Анна Иванова");
    expect(items[1]).toHaveTextContent("Борис");
    expect(items[1]).toHaveTextContent("Пн, 07.12.2026, 12:00");
  });

  it("показывает пустое состояние только после успешной загрузки", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    let resolveFetch: (meetings: Meeting[]) => void = () => {};
    fetchUpcomingMeetingsMock.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    renderOwnerPage();

    expect(screen.getByText("Загружаем предстоящие встречи…")).toBeInTheDocument();
    expect(screen.queryByText(NO_MEETINGS)).not.toBeInTheDocument();

    resolveFetch([]);
    expect(await screen.findByText(NO_MEETINGS)).toBeInTheDocument();
  });

  it("при ошибке загрузки встреч показывает ошибку без пустого состояния и повторяет запрос", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    fetchUpcomingMeetingsMock
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce([meeting]);

    renderOwnerPage();

    const section = screen.getByRole("region", { name: "Предстоящие встречи" });
    expect(
      await within(section).findByText("Не удалось загрузить предстоящие встречи."),
    ).toBeInTheDocument();
    expect(screen.queryByText(NO_MEETINGS)).not.toBeInTheDocument();

    fireEvent.click(within(section).getByRole("button", { name: "Повторить" }));

    expect(await within(section).findByText(/Анна Иванова/)).toBeInTheDocument();
    expect(fetchUpcomingMeetingsMock).toHaveBeenCalledTimes(2);
    expect(fetchMeetingTypesMock).toHaveBeenCalledTimes(1);
  });

  it("ошибка списка встреч не мешает показу типов встреч", async () => {
    fetchMeetingTypesMock.mockResolvedValue([meetingType]);
    fetchUpcomingMeetingsMock.mockRejectedValue(new Error("Сбой"));

    renderOwnerPage();

    expect(
      await screen.findByText("Не удалось загрузить предстоящие встречи."),
    ).toBeInTheDocument();
    expect(await screen.findByText("Короткий звонок")).toBeInTheDocument();
  });

  it("кнопка «Обновить» перезапрашивает оба списка", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    fetchUpcomingMeetingsMock.mockResolvedValueOnce([]).mockResolvedValueOnce([meeting]);

    renderOwnerPage();
    await screen.findByText(NO_MEETINGS);

    fireEvent.click(screen.getByRole("button", { name: "Обновить" }));

    expect(await screen.findByText(/Анна Иванова/)).toBeInTheDocument();
    expect(fetchMeetingTypesMock).toHaveBeenCalledTimes(2);
    expect(fetchUpcomingMeetingsMock).toHaveBeenCalledTimes(2);
  });

  it("не опрашивает API автоматически", async () => {
    vi.useFakeTimers();
    try {
      fetchMeetingTypesMock.mockResolvedValue([]);

      renderOwnerPage();
      await vi.advanceTimersByTimeAsync(120_000);

      expect(fetchMeetingTypesMock).toHaveBeenCalledTimes(1);
      expect(fetchUpcomingMeetingsMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("после создания типа обновляется только список типов", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);
    addMeetingTypeMock.mockResolvedValue(meetingType);

    renderOwnerPage();
    await screen.findByText(NO_MEETINGS);

    fillForm({ name: "Звонок", description: "Описание", durationMinutes: "30" });
    fireEvent.click(screen.getByRole("button", { name: "Создать тип встречи" }));
    await screen.findByText("Тип встречи создан");

    expect(fetchUpcomingMeetingsMock).toHaveBeenCalledTimes(1);
    expect(fetchMeetingTypesMock).toHaveBeenCalledTimes(1);
  });
});
