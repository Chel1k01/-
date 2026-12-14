import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { paymentMethodLabels, type CalendarData, type ServicePost } from "../shared/services";
import { useAppointmentSlots, visitLabel } from "./AppointmentSlots";
import { api } from "./api";
import type { StageTransition } from "./JournalBoard";
import { journalStage, journalStages, type JournalRow } from "./JournalWorkspace";
import "./journal-move-dialog.css";

const dayInMoscow = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Moscow" });

export function JournalMoveDialog({ entry, transition, mechanics, posts, busy, error, onClose, onConfirm }: {
  entry: JournalRow;
  transition: StageTransition;
  mechanics: { id: number; name: string }[];
  posts: ServicePost[];
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: (fields: FormData) => void;
}) {
  const labelId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const action = transition.action;
  const assigning = action === "assign";
  const scheduling = assigning || action === "confirm";
  const shortcut = action === "estimate" || action === "parts" || action === "decision";
  const today = dayInMoscow.format(new Date());
  const picker = useAppointmentSlots(entry.day, scheduling);
  const [time, setTime] = useState(entry.time);
  const [postId, setPostId] = useState(entry.postId ?? "");
  const [mechanicId, setMechanicId] = useState(entry.mechanic?.id ?? 0);
  const [availability, setAvailability] = useState<CalendarData>();
  const [availabilityOpen, setAvailabilityOpen] = useState(!scheduling);

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const previous = document.activeElement;
    panel.showModal();
    return () => {
      if (panel.open) panel.close();
      if (previous instanceof HTMLElement && previous.isConnected && document.activeElement === document.body) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    if (!assigning || !picker.day) return;
    const controller = new AbortController();
    api<CalendarData>(`journal/calendar?day=${encodeURIComponent(picker.day)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setAvailability(result); })
      .catch(() => { if (!controller.signal.aborted) setAvailability(undefined); });
    return () => controller.abort();
  }, [assigning, picker.day]);

  const selectedDay = availability?.day === picker.day ? availability : undefined;
  const selectedPost = selectedDay?.posts.find(post => post.id === postId);
  const currentSlot = picker.day === entry.day && time === entry.time;
  const times = [...new Set([...(picker.day === entry.day ? [entry.time] : []), ...picker.times])].sort();

  function postHoursAllow(hour: string) {
    return !selectedDay || !postId || Boolean(selectedPost?.active && selectedPost.hours.includes(hour));
  }

  const clashes = selectedDay?.entries.some(item => item.id !== entry.id && item.stage !== "CLOSED" && item.time === time &&
    (item.postId === postId && Boolean(postId) || item.mechanic?.id === mechanicId && Boolean(mechanicId))) ?? false;
  const mechanicAllowed = !selectedPost?.mechanicIds.length || selectedPost.mechanicIds.includes(mechanicId);
  const assignmentIssue = assigning && postId && time && !postHoursAllow(time) ? "Пост закрыт в выбранное время." :
    assigning && mechanicId && !mechanicAllowed ? "Этот механик не назначен на выбранный пост." :
    assigning && clashes ? "Пост или механик уже занят в выбранное время." : "";
  const invalidSchedule = scheduling && !currentSlot &&
    (!picker.day || picker.day < today || !time || !picker.times.includes(time));
  const canSubmit = !busy && !invalidSchedule && !assignmentIssue && (!assigning || Boolean(postId && mechanicId));

  function changeDay(day: string) {
    picker.changeDay(day);
    setTime(day === entry.day ? entry.time : "");
  }

  function close() {
    if (busy) return;
    dialog.current?.close();
    onClose();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    const fields = new FormData(event.currentTarget);
    const reason = fields.get("reason");
    if (typeof reason === "string" && !reason.trim()) {
      const control = event.currentTarget.elements.namedItem("reason");
      if (control instanceof HTMLTextAreaElement) {
        control.setCustomValidity("Укажите причину.");
        control.reportValidity();
      }
      return;
    }
    onConfirm(fields);
  }

  return <dialog className="journal-move-dialog" ref={dialog} aria-labelledby={labelId}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
    }}>
    <header className="journal-move-header">
      <div>
        <p className="journal-secondary">Заявка №{entry.id}</p>
        <h2 id={labelId}>{transition.label}</h2>
      </div>
      <button className="crm-button crm-button--plain" type="button" onClick={close} disabled={busy} autoFocus>Закрыть</button>
    </header>
    <div className="journal-move-context">
      <strong>{entry.car}</strong>
      <span>{entry.serviceName}</span>
      <span>Визит · {visitLabel(entry.day, entry.time)}</span>
      <p><span>{journalStages[journalStage(entry)]}</span> <span aria-hidden="true">→</span> <strong>{journalStages[transition.stage]}</strong></p>
    </div>
    <form className="journal-move-form" onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy}>
        {assigning && <>
          <label>Пост<select name="postId" value={postId} onChange={event => setPostId(event.target.value)} required>
            <option value="" disabled>{posts.length ? "Выберите пост" : "Нет доступных постов"}</option>
            {posts.filter(post => post.active).map(post => {
              const profile = selectedDay?.posts.find(candidate => candidate.id === post.id)?.profile;
              return <option key={post.id} value={post.id}>{post.name}{profile ? ` · ${profile}` : ""}</option>;
            })}
          </select></label>
          <label>Механик<select name="mechanicId" value={mechanicId || ""} onChange={event => setMechanicId(Number(event.target.value))} required>
            <option value="" disabled>{mechanics.length ? "Выберите механика" : "Нет доступных механиков"}</option>
            {mechanics.map(item => <option key={item.id} value={item.id}
              disabled={Boolean(selectedPost?.mechanicIds.length && !selectedPost.mechanicIds.includes(item.id))}>{item.name}</option>)}
          </select></label>
        </>}
        {scheduling && <>
          <div className="journal-move-schedule">
            <label>Дата визита<input type="date" name="day" value={picker.day}
              min={picker.day === entry.day && entry.day < today ? entry.day : today} required
              onChange={event => { setAvailabilityOpen(true); changeDay(event.target.value); }} /></label>
            <label>Время визита<select name="time" value={time} onFocus={() => setAvailabilityOpen(true)}
              onChange={event => setTime(event.target.value)} required>
              <option value="" disabled>Выберите время</option>
              {times.map(hour => <option key={hour} value={hour} disabled={!(picker.day === entry.day && hour === entry.time) && !postHoursAllow(hour)}>
                {hour}{picker.day === entry.day && hour === entry.time ? " · текущее" : ""}
              </option>)}
            </select></label>
          </div>
          {availabilityOpen && picker.status && !currentSlot && <p className="journal-secondary" role="status">{picker.status}</p>}
          {availabilityOpen && picker.offer && !currentSlot && !assigning && <button className="crm-button crm-button--plain" type="button"
            onClick={() => { if (picker.offer) { setTime(picker.offer.time); picker.chooseOffer(picker.offer); } }}>
            Ближайшее время · {visitLabel(picker.offer.day, picker.offer.time)}
          </button>}
        </>}
        {(action === "cancel" || scheduling && !currentSlot) && <label>
          {action === "cancel" ? "Причина отмены" : "Причина переноса"}
          <textarea name="reason" required maxLength={300} rows={3} onChange={event => event.target.setCustomValidity("")} />
        </label>}
        {action === "pay" && <label>Способ оплаты<select name="method" defaultValue="" required>
          <option value="" disabled>Выберите способ оплаты</option>
          {Object.entries(paymentMethodLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
      </fieldset>
      {shortcut && <p className="journal-secondary">{action === "estimate"
        ? "Добавьте результаты диагностики и отправьте смету из карточки заявки."
        : action === "decision" ? "Запишите полученное решение клиента в смете. Следующий статус определяется согласованными позициями."
          : "Примите запчасти в карточке заявки. Статус изменится после получения всех согласованных позиций."}</p>}
      {assignmentIssue && <p className="journal-secondary" role="status">{assignmentIssue}</p>}
      {error && <div className="journal-error" role="alert">{error}
        {scheduling && <button className="crm-button crm-button--plain" type="button" onClick={() => {
          picker.reload();
          if (!currentSlot) setTime("");
        }}>Обновить время</button>}
      </div>}
      <button className="crm-button crm-button--primary" type="submit" disabled={!canSubmit}>
        {busy ? "Сохраняем…" : shortcut ? "Открыть карточку" : transition.label}
      </button>
    </form>
  </dialog>;
}
