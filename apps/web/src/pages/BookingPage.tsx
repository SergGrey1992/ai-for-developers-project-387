import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import {
  bookMeeting,
  fetchMeetingTypes,
  fetchSlots,
  type ApiError,
  type Meeting,
  type MeetingType,
  type Slot,
} from "../api/booking";
import {
  formatFullDate,
  formatShortDate,
  isWeekend,
  parseDate,
  timeFromIso,
  TIME_ZONE,
} from "../format";

type LoadState = "loading" | "ready" | "error";

function buildDates(now: Date): string[] {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const today = formatter.format(now);
  const { year, month, day } = parseDate(today);
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1, day + index));
    return date.toISOString().slice(0, 10);
  });
}

function firstWorkingDate(dates: string[]): string {
  const today = dates[0];
  if (today && !isWeekend(today)) return today;
  return dates.find((date) => !isWeekend(date)) ?? today ?? "";
}

type GuestFormErrors = {
  guestName?: string;
  guestContact?: string;
  guestTopic?: string;
  booking?: string[];
};

type GuestFormValues = {
  guestName: string;
  guestContact: string;
  guestTopic: string;
};

function validateGuest({ guestName, guestContact, guestTopic }: GuestFormValues): GuestFormErrors {
  const errors: GuestFormErrors = {};
  if (guestName.length === 0) {
    errors.guestName = "Укажите имя.";
  } else if (guestName.length > 100) {
    errors.guestName = "Имя не должно быть длиннее 100 символов.";
  }
  if (guestContact.length === 0) {
    errors.guestContact = "Укажите, как с вами связаться.";
  } else if (guestContact.length > 200) {
    errors.guestContact = "Контакт не должен быть длиннее 200 символов.";
  }
  // Браузерный maxLength ограничивает обычный ввод, а клиентская проверка страхует
  // значения, попавшие в состояние сверх лимита (например, программно), и даёт
  // понятную ошибку до запроса.
  if (guestTopic.length > 200) {
    errors.guestTopic = "Тема не должна быть длиннее 200 символов.";
  }
  return errors;
}

function asApiError(error: unknown): ApiError | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "validation_error" ||
      error.code === "not_found" ||
      error.code === "slot_conflict")
  ) {
    return error as ApiError;
  }
  return null;
}

type BookingPageProps = {
  now?: () => Date;
};

export function BookingPage({ now }: BookingPageProps) {
  const initialNow = useMemo(() => (now ? now() : new Date()), [now]);
  const dates = useMemo(() => buildDates(initialNow), [initialNow]);
  const [typesState, setTypesState] = useState<LoadState>("loading");
  const [types, setTypes] = useState<MeetingType[]>([]);
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    firstWorkingDate(buildDates(initialNow)),
  );
  const [slotsState, setSlotsState] = useState<LoadState>("loading");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlotStart, setSelectedSlotStart] = useState<string | null>(null);

  const [guestName, setGuestName] = useState("");
  const [guestContact, setGuestContact] = useState("");
  const [guestTopic, setGuestTopic] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [guestErrors, setGuestErrors] = useState<GuestFormErrors>({});
  const [meeting, setMeeting] = useState<Meeting | null>(null);

  const selectedType = useMemo(
    () => types.find((type) => type.id === selectedTypeId) ?? null,
    [types, selectedTypeId],
  );

  const loadTypes = useCallback(async () => {
    setTypesState("loading");
    try {
      const data = await fetchMeetingTypes();
      setTypes(data);
      setTypesState("ready");
      setSelectedTypeId((current) => (data.some((type) => type.id === current) ? current : null));
    } catch {
      setTypesState("error");
    }
  }, []);

  const loadSlots = useCallback(async (typeId: string, date: string) => {
    setSlotsState("loading");
    setSlots([]);
    try {
      const data = await fetchSlots(typeId, date);
      setSlots(data);
      setSlotsState("ready");
    } catch {
      setSlotsState("error");
    }
  }, []);

  useEffect(() => {
    void loadTypes();
  }, [loadTypes]);

  useEffect(() => {
    if (!selectedTypeId) return;
    void loadSlots(selectedTypeId, selectedDate);
  }, [selectedTypeId, selectedDate, loadSlots]);

  function handleTypeSelect(typeId: string) {
    setSelectedTypeId(typeId);
    setSelectedSlotStart(null);
    setSubmitMessage(null);
    setGuestErrors({});
  }

  function handleDateSelect(date: string) {
    if (isWeekend(date)) return;
    setSelectedDate(date);
    setSelectedSlotStart(null);
    setSubmitMessage(null);
    setGuestErrors({});
  }

  function handleSlotSelect(startAt: string) {
    setSelectedSlotStart(startAt);
    setSubmitMessage(null);
    setGuestErrors({});
  }

  function handleBookAgain() {
    setMeeting(null);
    setSelectedTypeId(null);
    setSelectedSlotStart(null);
    setSelectedDate(firstWorkingDate(dates));
    setGuestName("");
    setGuestContact("");
    setGuestTopic("");
    setSubmitMessage(null);
    setGuestErrors({});
    void loadTypes();
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current || !selectedType || !selectedSlot) return;

    const trimmedName = guestName.trim();
    const trimmedContact = guestContact.trim();
    const trimmedTopic = guestTopic.trim();
    const errors = validateGuest({
      guestName: trimmedName,
      guestContact: trimmedContact,
      guestTopic: trimmedTopic,
    });
    setGuestErrors(errors);
    setSubmitMessage(null);
    if (Object.keys(errors).length > 0) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const created = await bookMeeting({
        meetingTypeId: selectedType.id,
        startAt: selectedSlot.startAt,
        guestName: trimmedName,
        guestContact: trimmedContact,
        ...(trimmedTopic ? { guestTopic: trimmedTopic } : {}),
      });
      setMeeting(created);
    } catch (error) {
      const apiError = asApiError(error);
      if (apiError?.code === "slot_conflict") {
        setSelectedSlotStart(null);
        setSubmitMessage("Это время уже заняли. Выберите другое.");
        void loadSlots(selectedType.id, selectedDate);
      } else if (apiError?.code === "validation_error") {
        const next: GuestFormErrors = {};
        for (const item of apiError.fieldErrors ?? []) {
          if (
            item.field === "guestName" ||
            item.field === "guestContact" ||
            item.field === "guestTopic"
          ) {
            next[item.field] = item.message;
          } else if (item.field === "startAt" || item.field === "meetingTypeId") {
            next.booking = [...(next.booking ?? []), item.message];
          }
        }
        setGuestErrors(next);
        setSubmitMessage(apiError.message);
      } else {
        setSubmitMessage("Не удалось записаться. Проверьте соединение и повторите.");
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const selectedSlot = slots.find((slot) => slot.startAt === selectedSlotStart) ?? null;

  if (meeting) {
    return (
      <main className="booking-page">
        <header className="booking-header">
          <Link className="logo" to="/">
            Календарь звонков
          </Link>
          <h1>Запись на звонок</h1>
        </header>

        <section
          className="booking-section booking-success"
          aria-labelledby="booking-success-heading"
        >
          <h2 id="booking-success-heading">Вы записаны</h2>
          <dl className="success-details">
            <dt>Тип встречи</dt>
            <dd>{meeting.meetingTypeName}</dd>
            <dt>Время</dt>
            <dd>
              {formatFullDate(meeting.startAt.slice(0, 10))}, {timeFromIso(meeting.startAt)}–
              {timeFromIso(meeting.endAt)} ({TIME_ZONE})
            </dd>
            <dt>Длительность</dt>
            <dd>{meeting.durationMinutes} мин</dd>
            <dt>Имя</dt>
            <dd>{meeting.guestName}</dd>
            <dt>Контакт</dt>
            <dd>{meeting.guestContact}</dd>
            {meeting.guestTopic && (
              <>
                <dt>Тема разговора</dt>
                <dd>{meeting.guestTopic}</dd>
              </>
            )}
          </dl>
          <div className="form-actions success-actions">
            <button className="button" type="button" onClick={handleBookAgain}>
              Записаться ещё
            </button>
            <Link className="button button-secondary" to="/">
              На главную
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="booking-page">
      <header className="booking-header">
        <Link className="logo" to="/">
          Календарь звонков
        </Link>
        <h1>Запись на звонок</h1>
      </header>

      <section className="booking-section" aria-labelledby="booking-types-heading">
        <h2 id="booking-types-heading">Тип встречи</h2>

        {typesState === "loading" && <p>Загружаем типы встреч…</p>}

        {typesState === "error" && (
          <div className="list-error">
            <p role="alert">Не удалось загрузить типы встреч.</p>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => void loadTypes()}
            >
              Повторить
            </button>
          </div>
        )}

        {typesState === "ready" && types.length === 0 && (
          <div className="booking-empty">
            <p>Типов встреч пока нет. Загляните позже.</p>
            <Link className="button" to="/">
              На главную
            </Link>
          </div>
        )}

        {typesState === "ready" && types.length > 0 && (
          <div className="type-cards">
            {types.map((type) => (
              <button
                key={type.id}
                type="button"
                className={`type-card${type.id === selectedTypeId ? " type-card-selected" : ""}`}
                onClick={() => handleTypeSelect(type.id)}
                aria-pressed={type.id === selectedTypeId}
              >
                <span className="type-card-name">{type.name}</span>
                <span className="type-card-duration">{type.durationMinutes} мин</span>
                <span className="type-card-description">{type.description}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {typesState === "ready" && types.length > 0 && selectedType && (
        <>
          <section className="booking-section" aria-labelledby="booking-dates-heading">
            <h2 id="booking-dates-heading">Дата</h2>
            <div className="date-strip" role="radiogroup" aria-label="Дата">
              {dates.map((date) => {
                const weekend = isWeekend(date);
                const selected = date === selectedDate;
                return (
                  <button
                    key={date}
                    data-date={date}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`date-button${selected ? " date-button-selected" : ""}${weekend ? " date-button-weekend" : ""}`}
                    disabled={weekend}
                    onClick={() => handleDateSelect(date)}
                  >
                    <span className="date-label">{formatShortDate(date)}</span>
                    {weekend && <span className="date-badge">выходной</span>}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="booking-section" aria-labelledby="booking-slots-heading">
            <h2 id="booking-slots-heading">Свободное время</h2>
            <p className="slots-heading">
              {formatFullDate(selectedDate)} — свободное время ({TIME_ZONE})
            </p>

            {slotsState === "loading" && <p>Загружаем свободное время…</p>}

            {slotsState === "error" && (
              <div className="list-error">
                <p role="alert">Не удалось загрузить свободное время.</p>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => selectedTypeId && void loadSlots(selectedTypeId, selectedDate)}
                >
                  Повторить
                </button>
              </div>
            )}

            {slotsState === "ready" && slots.length === 0 && (
              <p>На этот день свободных слотов нет. Выберите другой день.</p>
            )}

            {slotsState === "ready" && slots.length > 0 && (
              <div className="slots-list">
                {slots.map((slot) => (
                  <button
                    key={slot.startAt}
                    type="button"
                    className={`slot-button${slot.startAt === selectedSlotStart ? " slot-button-selected" : ""}`}
                    aria-pressed={slot.startAt === selectedSlotStart}
                    onClick={() => handleSlotSelect(slot.startAt)}
                  >
                    {timeFromIso(slot.startAt)}
                  </button>
                ))}
              </div>
            )}

            {selectedSlot && selectedType && (
              <p className="selected-slot">
                {timeFromIso(selectedSlot.startAt)}–{timeFromIso(selectedSlot.endAt)},{" "}
                {selectedType.durationMinutes} мин
              </p>
            )}

            {submitMessage && (
              <p className="form-error" role="alert">
                {submitMessage}
              </p>
            )}

            {guestErrors.booking?.map((message) => (
              <p className="form-error" role="alert" key={message}>
                {message}
              </p>
            ))}

            {selectedSlot && selectedType && (
              <form
                className="owner-form guest-form"
                onSubmit={(event) => void handleSubmit(event)}
                noValidate
              >
                <div className="field">
                  <label htmlFor="guest-name">Имя</label>
                  <input
                    id="guest-name"
                    type="text"
                    value={guestName}
                    onChange={(event) => setGuestName(event.target.value)}
                    aria-invalid={guestErrors.guestName ? "true" : "false"}
                    aria-describedby={guestErrors.guestName ? "guest-name-error" : undefined}
                  />
                  {guestErrors.guestName && (
                    <p className="field-error" id="guest-name-error">
                      {guestErrors.guestName}
                    </p>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="guest-contact">Контакт</label>
                  <input
                    id="guest-contact"
                    type="text"
                    value={guestContact}
                    onChange={(event) => setGuestContact(event.target.value)}
                    aria-invalid={guestErrors.guestContact ? "true" : "false"}
                    aria-describedby={
                      guestErrors.guestContact
                        ? "guest-contact-error guest-contact-hint"
                        : "guest-contact-hint"
                    }
                  />
                  <p className="field-hint" id="guest-contact-hint">
                    Как с вами связаться
                  </p>
                  {guestErrors.guestContact && (
                    <p className="field-error" id="guest-contact-error">
                      {guestErrors.guestContact}
                    </p>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="guest-topic">Тема разговора</label>
                  <input
                    id="guest-topic"
                    type="text"
                    value={guestTopic}
                    maxLength={200}
                    onChange={(event) => setGuestTopic(event.target.value)}
                    aria-invalid={guestErrors.guestTopic ? "true" : "false"}
                    aria-describedby={
                      guestErrors.guestTopic
                        ? "guest-topic-error guest-topic-hint"
                        : "guest-topic-hint"
                    }
                  />
                  <p className="field-hint" id="guest-topic-hint">
                    Необязательно: о чём вы хотите поговорить
                  </p>
                  {guestErrors.guestTopic && (
                    <p className="field-error" id="guest-topic-error">
                      {guestErrors.guestTopic}
                    </p>
                  )}
                </div>
                <div className="form-actions">
                  <button className="button" type="submit" disabled={submitting}>
                    {submitting ? "Записываем…" : "Записаться"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </>
      )}
    </main>
  );
}
