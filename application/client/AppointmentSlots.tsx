import { useEffect, useRef, useState, type FormEvent } from "react";
import { movableStages, type Booking, type DaySlots, type VisitChange, type VisitSlot } from "../shared/services";
import { api, ApiError } from "./api";

const moscowDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });
const russianDay = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "UTC" });

export function visitLabel(day: string, time: string) {
  return `${russianDay.format(new Date(`${day}T00:00:00Z`))}, ${time} МСК`;
}

export function useAppointmentSlots(initialDay: string, enabled = true, initialTime = "") {
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(initialTime);
  const [slots, setSlots] = useState<DaySlots>();
  const [status, setStatus] = useState("");
  const [offer, setOffer] = useState<VisitSlot | null>(null);
  const [revision, setRevision] = useState(0);
  const proposed = useRef<string | undefined>(initialTime || undefined);

  useEffect(() => {
    if (!enabled || !day) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const candidate = proposed.current;
    async function load() {
      try {
        const available = await api<DaySlots>(`slots?day=${encodeURIComponent(day)}&details=1`, options);
        setSlots(available);
        const unavailable = candidate && !available.times.includes(candidate);
        if (!unavailable && available.times.length) { setStatus(""); return; }
        if (unavailable) setTime("");
        setStatus(unavailable ? "Предложенное время уже недоступно." : available.hours.length ? "На эту дату свободного времени нет." : "В этот день сервис закрыт.");
        const query = new URLSearchParams({ day, ...(candidate ? { time: candidate } : {}) });
        const result = await api<{ nearest: VisitSlot | null }>(`slots/nearest?${query}`, options);
        setOffer(result.nearest);
        if (!result.nearest) setStatus("Свободных интервалов в ближайшие 30 дней нет.");
      } catch (error) {
        if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : "Не удалось загрузить расписание.");
      }
    }
    void load();
    return () => controller.abort();
  }, [day, enabled, revision]);

  function reload(suggestion: VisitSlot | null = null) {
    proposed.current = undefined;
    setTime("");
    setSlots(undefined);
    setStatus("");
    setOffer(suggestion);
    setRevision(value => value + 1);
  }

  function changeDay(date: string) {
    setDay(date);
    reload();
  }

  function chooseOffer(slot: VisitSlot) {
    proposed.current = slot.time;
    setDay(slot.day);
    setTime(slot.time);
    setSlots(undefined);
    setStatus("");
    setOffer(null);
    setRevision(value => value + 1);
  }

  return { day, time, times: slots?.times ?? [], hours: slots?.hours ?? [], status, offer, valid: slots?.times.includes(time) ?? false,
    setTime, changeDay, chooseOffer, reload };
}

type SlotPicker = ReturnType<typeof useAppointmentSlots>;

export function VisitDate({ picker }: { picker: SlotPicker }) {
  return <label>Дата<input type="date" min={moscowDay.format(new Date())} value={picker.day} required
    onChange={event => picker.changeDay(event.target.value)} /></label>;
}

export function VisitTimes({ picker }: { picker: SlotPicker }) {
  const offer = picker.offer;
  return <fieldset><legend>Время визита</legend>
    <div className="grid">{picker.hours.map(hour => <label key={hour} className={picker.times.includes(hour) ? "t" : "t busy"}>
      <input type="radio" name="time" value={hour} disabled={!picker.times.includes(hour)} checked={hour === picker.time}
        onChange={() => picker.setTime(hour)} /><span>{hour}</span>
    </label>)}</div>
    {picker.status && <p className="sub" role="status">{picker.status}</p>}
    {offer && <button type="button" className="btn btn-ghost slot-offer" onClick={() => picker.chooseOffer(offer)}>
      Выбрать ближайшее время · {visitLabel(offer.day, offer.time)}
    </button>}
  </fieldset>;
}

function RescheduleForm({ booking, onSaved }: { booking: Booking; onSaved: (booking: Booking) => void }) {
  const today = moscowDay.format(new Date());
  const picker = useAppointmentSlots(booking.day < today ? today : booking.day);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason) { setStatus("Укажите причину переноса."); return; }
    setPending(true);
    setStatus("");
    try {
      const updated = await api<Booking>(`bookings/${booking.id}/reschedule`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: picker.day, time: picker.time, version: booking.scheduleVersion, reason })
      });
      onSaved(updated);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) picker.reload(error.nearest);
      setStatus(error instanceof Error ? error.message : "Не удалось перенести визит.");
    } finally {
      setPending(false);
    }
  }

  return <form className="visit-change-form" onSubmit={submit}>
    <p>Текущее время · {visitLabel(booking.day, booking.time)}</p>
    <VisitDate picker={picker} />
    <VisitTimes picker={picker} />
    <label>Причина переноса<textarea name="reason" required maxLength={300} rows={2} /></label>
    <button className="btn btn-primary" disabled={pending || !picker.valid}>Сохранить новое время</button>
    <p className="feedback" role="status">{status}</p>
  </form>;
}

export function VisitChanges({ booking, staff = false, onChange }: {
  booking: Booking; staff?: boolean; onChange: (booking: Booking) => void;
}) {
  const movable = !booking.cancelled && movableStages.includes(booking.stage)
    && (staff || Date.parse(`${booking.day}T${booking.time}:00+03:00`) > Date.now());
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<VisitChange[]>([]);
  const [status, setStatus] = useState("");
  const hasHistory = booking.scheduleVersion > 0;

  useEffect(() => {
    if (!open || !hasHistory) return;
    const controller = new AbortController();
    api<VisitChange[]>(`bookings/${booking.id}/reschedules`, { signal: controller.signal }).then(setHistory)
      .catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    return () => controller.abort();
  }, [booking.id, booking.scheduleVersion, hasHistory, open]);

  if (!movable && !hasHistory) return null;
  return <details className="request-details" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{movable ? "Перенос визита" : "История переносов"}</summary>
    <p className="feedback" role="status">{status}</p>
    {movable && (editing
      ? <RescheduleForm booking={booking} key={booking.scheduleVersion} onSaved={updated => {
        onChange(updated);
        setEditing(false);
        setStatus(`Визит перенесён на ${visitLabel(updated.day, updated.time)}.`);
      }} />
      : <button type="button" className="btn btn-ghost" onClick={() => { setStatus(""); setEditing(true); }}>Выбрать новое время</button>)}
    {history.length > 0 && <ul className="fulfillment-list visit-history">{history.map(change => <li key={change.id}>
      {visitLabel(change.fromDay, change.fromTime)} → {visitLabel(change.toDay, change.toTime)}
      <p>Причина · {change.reason}</p>
    </li>)}</ul>}
  </details>;
}
