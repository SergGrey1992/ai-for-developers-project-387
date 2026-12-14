import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import {
  addMeetingType,
  fetchMeetingTypes,
  fetchUpcomingMeetings,
  type Meeting,
  type MeetingType,
} from "../api/meetingTypes";
import { formatMeetingRange } from "../format";
import { apiErrorMessage } from "../api/apiErrorMessage";

type LoadState = "loading" | "ready" | "error";
type SubmitState = "idle" | "saving";
type FormErrors = Partial<Record<"name" | "description" | "durationMinutes", string>>;

function validateForm(values: {
  name: string;
  description: string;
  durationMinutes: string;
}): FormErrors {
  const errors: FormErrors = {};

  if (values.name.length === 0) {
    errors.name = "Укажите название типа встречи.";
  } else if (values.name.length > 100) {
    errors.name = "Название не должно быть длиннее 100 символов.";
  }

  if (values.description.length === 0) {
    errors.description = "Укажите описание типа встречи.";
  } else if (values.description.length > 500) {
    errors.description = "Описание не должно быть длиннее 500 символов.";
  }

  const durationMinutes = Number(values.durationMinutes);
  if (
    values.durationMinutes.length === 0 ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 1 ||
    durationMinutes > 540
  ) {
    errors.durationMinutes = "Укажите длительность от 1 до 540 минут.";
  }

  return errors;
}

export function OwnerPage() {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [meetingTypes, setMeetingTypes] = useState<MeetingType[]>([]);
  const [meetingsState, setMeetingsState] = useState<LoadState>("loading");
  const [meetings, setMeetings] = useState<Meeting[]>([]);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [submitState, setSubmitState] = useState<SubmitState>("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const load = useCallback(async () => {
    setLoadState("loading");
    try {
      setMeetingTypes(await fetchMeetingTypes());
      setLoadState("ready");
    } catch {
      setLoadState("error");
    }
  }, []);

  const loadMeetings = useCallback(async () => {
    setMeetingsState("loading");
    try {
      setMeetings(await fetchUpcomingMeetings());
      setMeetingsState("ready");
    } catch {
      setMeetingsState("error");
    }
  }, []);

  useEffect(() => {
    void load();
    void loadMeetings();
  }, [load, loadMeetings]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccess(false);
    setSubmitError(null);

    const trimmed = {
      name: name.trim(),
      description: description.trim(),
      durationMinutes: durationMinutes.trim(),
    };
    const errors = validateForm(trimmed);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitState("saving");
    try {
      const created = await addMeetingType({
        name: trimmed.name,
        description: trimmed.description,
        durationMinutes: Number(trimmed.durationMinutes),
      });
      setMeetingTypes((current) => [created, ...current]);
      setLoadState((current) => (current === "error" ? current : "ready"));
      setName("");
      setDescription("");
      setDurationMinutes("");
      setSuccess(true);
    } catch (error) {
      setSubmitError(apiErrorMessage(error, "Не удалось создать тип встречи. Попробуйте ещё раз."));
    } finally {
      setSubmitState("idle");
    }
  }

  return (
    <>
      <header className="header">
        <Link className="logo" to="/">
          Календарь звонков
        </Link>
      </header>

      <main className="owner">
        <div className="owner-title">
          <h1>Календарь владельца</h1>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => {
              void load();
              void loadMeetings();
            }}
          >
            Обновить
          </button>
        </div>

        <section className="owner-section" aria-labelledby="new-meeting-type-heading">
          <h2 id="new-meeting-type-heading">Новый тип встречи</h2>
          <form className="owner-form" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="meeting-type-name">Название</label>
              <input
                id="meeting-type-name"
                type="text"
                value={name}
                maxLength={100}
                aria-invalid={Boolean(formErrors.name)}
                aria-describedby={formErrors.name ? "meeting-type-name-error" : undefined}
                onChange={(event) => setName(event.target.value)}
              />
              {formErrors.name && (
                <p className="field-error" id="meeting-type-name-error">
                  {formErrors.name}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="meeting-type-description">Описание</label>
              <textarea
                id="meeting-type-description"
                value={description}
                maxLength={500}
                rows={3}
                aria-invalid={Boolean(formErrors.description)}
                aria-describedby={
                  formErrors.description ? "meeting-type-description-error" : undefined
                }
                onChange={(event) => setDescription(event.target.value)}
              />
              {formErrors.description && (
                <p className="field-error" id="meeting-type-description-error">
                  {formErrors.description}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="meeting-type-duration">Длительность, мин</label>
              <input
                id="meeting-type-duration"
                type="number"
                inputMode="numeric"
                min={1}
                max={540}
                step={1}
                value={durationMinutes}
                aria-invalid={Boolean(formErrors.durationMinutes)}
                aria-describedby={
                  formErrors.durationMinutes ? "meeting-type-duration-error" : undefined
                }
                onChange={(event) => setDurationMinutes(event.target.value)}
              />
              {formErrors.durationMinutes && (
                <p className="field-error" id="meeting-type-duration-error">
                  {formErrors.durationMinutes}
                </p>
              )}
            </div>

            <div className="form-actions">
              <button className="button" type="submit" disabled={submitState === "saving"}>
                {submitState === "saving" ? "Создаём…" : "Создать тип встречи"}
              </button>
            </div>

            {submitError && (
              <p className="form-error" role="alert">
                {submitError}
              </p>
            )}
            {success && (
              <p className="form-success" role="status">
                Тип встречи создан
              </p>
            )}
          </form>
        </section>

        <section className="owner-section" aria-labelledby="meeting-types-heading">
          <h2 id="meeting-types-heading">Типы встреч</h2>

          {loadState === "loading" && <p>Загружаем типы встреч…</p>}

          {loadState === "error" && (
            <div className="list-error">
              <p role="alert">Не удалось загрузить типы встреч.</p>
              <button className="button button-secondary" type="button" onClick={() => void load()}>
                Повторить
              </button>
            </div>
          )}

          {loadState === "ready" && meetingTypes.length === 0 && (
            <p>Типов встреч пока нет. Создайте первый тип встречи.</p>
          )}

          {loadState === "ready" && meetingTypes.length > 0 && (
            <ul className="meeting-type-list">
              {meetingTypes.map((meetingType) => (
                <li className="meeting-type-card" key={meetingType.id}>
                  <h3>{meetingType.name}</h3>
                  <p>{meetingType.description}</p>
                  <p className="meeting-type-duration">{meetingType.durationMinutes} мин</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="owner-section" aria-labelledby="upcoming-meetings-heading">
          <h2 id="upcoming-meetings-heading">Предстоящие встречи</h2>

          {meetingsState === "loading" && <p>Загружаем предстоящие встречи…</p>}

          {meetingsState === "error" && (
            <div className="list-error">
              <p role="alert">Не удалось загрузить предстоящие встречи.</p>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => void loadMeetings()}
              >
                Повторить
              </button>
            </div>
          )}

          {meetingsState === "ready" && meetings.length === 0 && (
            <p>Предстоящих встреч пока нет.</p>
          )}

          {meetingsState === "ready" && meetings.length > 0 && (
            <ul className="meeting-type-list">
              {meetings.map((meeting) => (
                <li className="meeting-type-card" key={meeting.id}>
                  <h3>{formatMeetingRange(meeting.startAt, meeting.endAt)}</h3>
                  <p>{meeting.meetingTypeName}</p>
                  <p className="meeting-type-duration">{meeting.durationMinutes} мин</p>
                  <p>
                    {meeting.guestName}, {meeting.guestContact}
                  </p>
                  {meeting.guestTopic && <p>Тема разговора: {meeting.guestTopic}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
