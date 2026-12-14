import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Meeting, MeetingType, Slot } from "../api/booking";
import { bookMeeting, fetchMeetingTypes, fetchSlots } from "../api/booking";
import { BookingPage } from "./BookingPage";

vi.mock("../api/booking");

const fetchMeetingTypesMock = vi.mocked(fetchMeetingTypes);
const fetchSlotsMock = vi.mocked(fetchSlots);
const bookMeetingMock = vi.mocked(bookMeeting);

const meetingTypes: MeetingType[] = [
  {
    id: "type-1",
    name: "Звонок 30 минут",
    description: "Короткий звонок",
    durationMinutes: 30,
  },
  {
    id: "type-2",
    name: "Часовая встреча",
    description: "Длинный разговор",
    durationMinutes: 60,
  },
];

const slots: Slot[] = [
  { startAt: "2026-12-04T10:00:00+03:00", endAt: "2026-12-04T10:30:00+03:00" },
  { startAt: "2026-12-04T10:30:00+03:00", endAt: "2026-12-04T11:00:00+03:00" },
];

const now = () => new Date("2026-12-04T10:00:00+03:00");

async function selectType(name: RegExp | string = /Звонок 30 минут/) {
  fireEvent.click(await screen.findByRole("button", { name }));
}

function renderBookingPage() {
  render(
    <MemoryRouter initialEntries={["/booking"]}>
      <BookingPage now={now} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchMeetingTypesMock.mockReset();
  fetchSlotsMock.mockReset();
  bookMeetingMock.mockReset();
});

describe("страница записи", () => {
  it("пока тип не выбран, не подсвечивает карточки и не показывает даты и слоты", async () => {
    fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
    fetchSlotsMock.mockResolvedValue(slots);

    renderBookingPage();

    expect(await screen.findByText("Звонок 30 минут")).toBeInTheDocument();
    expect(screen.queryByRole("button", { pressed: true })).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Дата" })).not.toBeInTheDocument();
    expect(screen.queryByText("Свободное время")).not.toBeInTheDocument();
    expect(fetchSlotsMock).not.toHaveBeenCalled();
  });

  it("показывает типы встреч, ленту дат и слоты для выбранного дня", async () => {
    fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
    fetchSlotsMock.mockResolvedValue(slots);

    renderBookingPage();

    await selectType();
    expect(screen.getByRole("button", { name: /Звонок 30 минут/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("30 мин")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Пт, 04\.12/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Сб, 05\.12/i })).toBeDisabled();

    expect(screen.getAllByText("выходной", { selector: ".date-badge" })).toHaveLength(4);

    await waitFor(() => expect(fetchSlotsMock).toHaveBeenCalledWith("type-1", "2026-12-04"));
    expect(screen.getByText("Пт, 04.12.2026 — свободное время (Europe/Minsk)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10:00" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10:30" })).toBeInTheDocument();
  });

  it("показывает пустое состояние, когда типов встреч нет", async () => {
    fetchMeetingTypesMock.mockResolvedValue([]);

    renderBookingPage();

    expect(await screen.findByText("Типов встреч пока нет. Загляните позже.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "На главную" })).toHaveAttribute("href", "/");
  });

  it("показывает ошибку загрузки типов и повторяет запрос", async () => {
    fetchMeetingTypesMock
      .mockRejectedValueOnce(new Error("Сеть"))
      .mockResolvedValueOnce(meetingTypes);
    fetchSlotsMock.mockResolvedValue(slots);

    renderBookingPage();

    expect(await screen.findByText("Не удалось загрузить типы встреч.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(await screen.findByText("Звонок 30 минут")).toBeInTheDocument();
    expect(fetchMeetingTypesMock).toHaveBeenCalledTimes(2);
  });

  it("показывает пустое состояние дня, если слотов нет", async () => {
    fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
    fetchSlotsMock.mockResolvedValue([]);

    renderBookingPage();
    await selectType();

    expect(
      await screen.findByText("На этот день свободных слотов нет. Выберите другой день."),
    ).toBeInTheDocument();
  });

  it("показывает ошибку загрузки слотов и повторяет запрос", async () => {
    fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
    fetchSlotsMock.mockRejectedValueOnce(new Error("Сеть")).mockResolvedValueOnce(slots);

    renderBookingPage();
    await selectType();

    expect(await screen.findByText("Не удалось загрузить свободное время.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    expect(await screen.findByRole("button", { name: "10:00" })).toBeInTheDocument();
    expect(fetchSlotsMock).toHaveBeenCalledTimes(2);
  });

  it("показывает выбранный слот с интервалом и длительностью", async () => {
    fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
    fetchSlotsMock.mockResolvedValue(slots);

    renderBookingPage();
    await selectType();
    await screen.findByRole("button", { name: "10:00" });

    fireEvent.click(screen.getByRole("button", { name: "10:00" }));

    expect(screen.getByText("10:00–10:30, 30 мин")).toBeInTheDocument();
  });

  it("при смене типа сбрасывает выбранный слот и загружает слоты для нового типа", async () => {
    fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
    fetchSlotsMock.mockResolvedValue(slots);

    renderBookingPage();
    await selectType();
    await screen.findByRole("button", { name: "10:00" });
    fireEvent.click(screen.getByRole("button", { name: "10:00" }));
    expect(screen.getByText("10:00–10:30, 30 мин")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Часовая встреча/i }));

    await waitFor(() => expect(fetchSlotsMock).toHaveBeenLastCalledWith("type-2", "2026-12-04"));
    expect(screen.queryByText("10:00–10:30, 30 мин")).not.toBeInTheDocument();
  });

  describe("запись на слот", () => {
    const meeting: Meeting = {
      id: "meeting-1",
      meetingTypeId: "type-1",
      meetingTypeName: "Звонок 30 минут",
      startAt: "2026-12-04T10:00:00+03:00",
      endAt: "2026-12-04T10:30:00+03:00",
      durationMinutes: 30,
      guestName: "Анна",
      guestContact: "@anna",
    };

    async function openForm() {
      fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
      fetchSlotsMock.mockResolvedValue(slots);
      renderBookingPage();
      await selectType();
      fireEvent.click(await screen.findByRole("button", { name: "10:00" }));
    }

    function fill(name: string, contact: string) {
      fireEvent.change(screen.getByLabelText("Имя"), { target: { value: name } });
      fireEvent.change(screen.getByLabelText("Контакт"), { target: { value: contact } });
    }

    it("отправляет обрезанную тему разговора и показывает её в подтверждении", async () => {
      const meetingWithTopic: Meeting = {
        ...meeting,
        guestTopic: "Вопрос по оплате",
      };
      bookMeetingMock.mockResolvedValue(meetingWithTopic);
      await openForm();
      fill("Анна", "@anna");
      fireEvent.change(screen.getByLabelText("Тема разговора"), {
        target: { value: "  Вопрос по оплате  " },
      });

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(await screen.findByText("Вы записаны")).toBeInTheDocument();
      expect(bookMeetingMock).toHaveBeenCalledWith({
        meetingTypeId: "type-1",
        startAt: "2026-12-04T10:00:00+03:00",
        guestName: "Анна",
        guestContact: "@anna",
        guestTopic: "Вопрос по оплате",
      });
      expect(screen.getByText("Тема разговора")).toBeInTheDocument();
      expect(screen.getByText("Вопрос по оплате")).toBeInTheDocument();
    });

    it("показывает поля имени и контакта только после выбора слота", async () => {
      fetchMeetingTypesMock.mockResolvedValue(meetingTypes);
      fetchSlotsMock.mockResolvedValue(slots);
      renderBookingPage();
      await selectType();
      await screen.findByRole("button", { name: "10:00" });

      expect(screen.queryByLabelText("Имя")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "10:00" }));

      expect(screen.getByLabelText("Имя")).toBeInTheDocument();
      expect(screen.getByLabelText("Контакт")).toBeInTheDocument();
      expect(screen.getByText("Как с вами связаться")).toBeInTheDocument();
    });

    it("показывает необязательное поле темы разговора с ограничением 200 символов", async () => {
      await openForm();

      const topicInput = screen.getByLabelText("Тема разговора");
      expect(topicInput).toHaveAttribute("type", "text");
      expect(topicInput).toHaveAttribute("maxlength", "200");
      expect(topicInput).not.toHaveAttribute("required");
      expect(screen.getByText("Необязательно: о чём вы хотите поговорить")).toBeInTheDocument();
    });

    it("не отправляет тему из одних пробелов и не показывает строку в подтверждении", async () => {
      bookMeetingMock.mockResolvedValue(meeting);
      await openForm();
      fill("Анна", "@anna");
      fireEvent.change(screen.getByLabelText("Тема разговора"), { target: { value: "   " } });

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(await screen.findByText("Пт, 04.12.2026, 10:00–10:30 (Europe/Minsk)")).toBeVisible();
      expect(bookMeetingMock).toHaveBeenCalledWith({
        meetingTypeId: "type-1",
        startAt: "2026-12-04T10:00:00+03:00",
        guestName: "Анна",
        guestContact: "@anna",
      });
      expect(screen.queryByText("Тема разговора")).not.toBeInTheDocument();
    });

    it("не отправляет запрос и показывает ошибку, если тема длиннее 200 символов", async () => {
      await openForm();
      fill("Анна", "@anna");
      fireEvent.change(screen.getByLabelText("Тема разговора"), {
        target: { value: "а".repeat(201) },
      });

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(screen.getByText("Тема не должна быть длиннее 200 символов.")).toBeInTheDocument();
      expect(screen.getByLabelText("Тема разговора")).toHaveAttribute("aria-invalid", "true");
      expect(bookMeetingMock).not.toHaveBeenCalled();
    });

    it("показывает ошибку поля темы от API и сохраняет ввод", async () => {
      bookMeetingMock.mockRejectedValue({
        code: "validation_error",
        message: "Проверьте правильность заполнения полей.",
        fieldErrors: [
          { field: "guestTopic", message: "Тема не должна быть длиннее 200 символов." },
        ],
      });
      await openForm();
      fill("Анна", "@anna");
      fireEvent.change(screen.getByLabelText("Тема разговора"), {
        target: { value: "Вопрос по оплате" },
      });

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(await screen.findByText("Тема не должна быть длиннее 200 символов.")).toBeVisible();
      expect(screen.getByLabelText("Тема разговора")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByLabelText("Тема разговора")).toHaveValue("Вопрос по оплате");
    });

    it("не отправляет пустые и слишком длинные значения", async () => {
      await openForm();
      fill("   ", "  ");
      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(screen.getByText("Укажите имя.")).toBeInTheDocument();
      expect(screen.getByText("Укажите, как с вами связаться.")).toBeInTheDocument();

      fill("а".repeat(101), "б".repeat(201));
      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(screen.getByText("Имя не должно быть длиннее 100 символов.")).toBeInTheDocument();
      expect(screen.getByText("Контакт не должен быть длиннее 200 символов.")).toBeInTheDocument();
      expect(bookMeetingMock).not.toHaveBeenCalled();
    });

    it("после успеха показывает карточку и сбрасывает форму кнопкой «Записаться ещё»", async () => {
      bookMeetingMock.mockResolvedValue(meeting);
      await openForm();
      fill("  Анна ", " @anna  ");

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(await screen.findByText("Пт, 04.12.2026, 10:00–10:30 (Europe/Minsk)")).toBeVisible();
      expect(bookMeetingMock).toHaveBeenCalledWith({
        meetingTypeId: "type-1",
        startAt: "2026-12-04T10:00:00+03:00",
        guestName: "Анна",
        guestContact: "@anna",
      });
      expect(screen.getByText("Звонок 30 минут")).toBeInTheDocument();
      expect(screen.getByText("30 мин")).toBeInTheDocument();
      expect(screen.getByText("Анна")).toBeInTheDocument();
      expect(screen.getByText("@anna")).toBeInTheDocument();
      expect(screen.queryByText("Тема разговора")).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "На главную" })).toHaveAttribute("href", "/");

      fireEvent.click(screen.getByRole("button", { name: "Записаться ещё" }));

      expect(await screen.findByRole("button", { name: /Звонок 30 минут/ })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(screen.queryByRole("button", { name: "10:00" })).not.toBeInTheDocument();
      expect(screen.queryByRole("radiogroup", { name: "Дата" })).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Имя")).not.toBeInTheDocument();
      expect(fetchMeetingTypesMock).toHaveBeenCalledTimes(2);

      await selectType();
      fireEvent.click(await screen.findByRole("button", { name: "10:00" }));
      expect(screen.getByLabelText("Имя")).toHaveValue("");
      expect(screen.getByLabelText("Контакт")).toHaveValue("");
    });

    it("при 409 сохраняет ввод, включая тему, сбрасывает слот и перезагружает слоты", async () => {
      bookMeetingMock.mockRejectedValue({
        code: "slot_conflict",
        message: "Это время уже занято.",
      });
      await openForm();
      fill("Анна", "@anna");
      fireEvent.change(screen.getByLabelText("Тема разговора"), {
        target: { value: "Вопрос по оплате" },
      });
      fetchSlotsMock.mockResolvedValue([slots[1]!]);

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(bookMeetingMock).toHaveBeenCalledWith({
        meetingTypeId: "type-1",
        startAt: "2026-12-04T10:00:00+03:00",
        guestName: "Анна",
        guestContact: "@anna",
        guestTopic: "Вопрос по оплате",
      });
      expect(await screen.findByText("Это время уже заняли. Выберите другое.")).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: "10:00" })).not.toBeInTheDocument(),
      );
      expect(screen.getByRole("button", { name: "10:30" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Имя")).not.toBeInTheDocument();
      expect(fetchSlotsMock).toHaveBeenLastCalledWith("type-1", "2026-12-04");
      expect(screen.getByRole("radio", { name: /Пт, 04\.12/i })).toBeChecked();

      fireEvent.click(screen.getByRole("button", { name: "10:30" }));
      expect(screen.getByLabelText("Имя")).toHaveValue("Анна");
      expect(screen.getByLabelText("Контакт")).toHaveValue("@anna");
      expect(screen.getByLabelText("Тема разговора")).toHaveValue("Вопрос по оплате");
    });

    it("при 400 показывает ошибки полей и сохраняет ввод", async () => {
      bookMeetingMock.mockRejectedValue({
        code: "validation_error",
        message: "Проверьте правильность заполнения полей.",
        fieldErrors: [{ field: "guestContact", message: "Укажите, как с вами связаться." }],
      });
      await openForm();
      fill("Анна", "@anna");

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(await screen.findByText("Проверьте правильность заполнения полей.")).toBeVisible();
      expect(screen.getByText("Укажите, как с вами связаться.")).toBeVisible();
      expect(screen.getByLabelText("Контакт")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByLabelText("Имя")).toHaveAttribute("aria-invalid", "false");
      expect(screen.getByLabelText("Имя")).toHaveValue("Анна");
      expect(screen.getByLabelText("Контакт")).toHaveValue("@anna");
      expect(screen.getByText("10:00–10:30, 30 мин")).toBeInTheDocument();
    });

    it("при 400 по времени или типу показывает читаемое сообщение у формы", async () => {
      bookMeetingMock.mockRejectedValue({
        code: "validation_error",
        message: "Проверьте правильность заполнения полей.",
        fieldErrors: [
          { field: "startAt", message: "Время начала не совпадает с сеткой слотов." },
          { field: "meetingTypeId", message: "Тип встречи не найден." },
        ],
      });
      await openForm();
      fill("Анна", "@anna");

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));

      expect(await screen.findByText("Время начала не совпадает с сеткой слотов.")).toBeVisible();
      expect(screen.getByText("Тип встречи не найден.")).toBeVisible();
      expect(screen.getByLabelText("Имя")).toHaveValue("Анна");
    });

    it("при сетевой ошибке даёт повторить отправку", async () => {
      bookMeetingMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      bookMeetingMock.mockResolvedValueOnce(meeting);
      await openForm();
      fill("Анна", "@anna");

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));
      expect(
        await screen.findByText("Не удалось записаться. Проверьте соединение и повторите."),
      ).toBeVisible();

      fireEvent.click(screen.getByRole("button", { name: "Записаться" }));
      expect(await screen.findByText("Пт, 04.12.2026, 10:00–10:30 (Europe/Minsk)")).toBeVisible();
      expect(bookMeetingMock).toHaveBeenCalledTimes(2);
    });

    it("двойной клик отправляет одну запись и блокирует кнопку", async () => {
      let resolve: (value: Meeting) => void = () => {};
      bookMeetingMock.mockReturnValue(
        new Promise<Meeting>((done) => {
          resolve = done;
        }),
      );
      await openForm();
      fill("Анна", "@anna");

      const button = screen.getByRole("button", { name: "Записаться" });
      fireEvent.click(button);
      fireEvent.click(button);

      expect(bookMeetingMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Записываем…" })).toBeDisabled();

      await act(async () => resolve(meeting));
      expect(await screen.findByText("Пт, 04.12.2026, 10:00–10:30 (Europe/Minsk)")).toBeVisible();
      expect(bookMeetingMock).toHaveBeenCalledTimes(1);
    });

    it("смена типа сбрасывает только слот, имя и контакт сохраняются", async () => {
      await openForm();
      fill("Анна", "@anna");

      fireEvent.click(screen.getByRole("button", { name: /Часовая встреча/i }));
      await waitFor(() => expect(fetchSlotsMock).toHaveBeenLastCalledWith("type-2", "2026-12-04"));
      expect(screen.queryByLabelText("Имя")).not.toBeInTheDocument();

      fireEvent.click(await screen.findByRole("button", { name: "10:00" }));
      expect(screen.getByLabelText("Имя")).toHaveValue("Анна");
      expect(screen.getByLabelText("Контакт")).toHaveValue("@anna");
    });

    it("смена даты сбрасывает только слот, имя и контакт сохраняются", async () => {
      await openForm();
      fill("Анна", "@anna");

      fireEvent.click(screen.getByRole("radio", { name: /Пн, 07\.12/i }));
      await waitFor(() => expect(fetchSlotsMock).toHaveBeenLastCalledWith("type-1", "2026-12-07"));
      expect(screen.queryByLabelText("Имя")).not.toBeInTheDocument();

      fireEvent.click(await screen.findByRole("button", { name: "10:00" }));
      expect(screen.getByLabelText("Имя")).toHaveValue("Анна");
      expect(screen.getByLabelText("Контакт")).toHaveValue("@anna");
    });
  });
});
