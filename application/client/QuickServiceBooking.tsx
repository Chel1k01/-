import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { Booking, CustomerCard, PublicService, Viewer, VisitSlot } from "../shared/services";
import { api, ApiError } from "./api";
import { visitLabel } from "./AppointmentSlots";

const moscowDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });

export function QuickServiceBooking({ service, viewer, onClose }: { service: PublicService; viewer: Viewer | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [slot, setSlot] = useState<VisitSlot | null>();
  const [profile, setProfile] = useState<CustomerCard>();
  const [pending, setPending] = useState(false);
  const [booking, setBooking] = useState<Booking>();
  const [error, setError] = useState("");
  const vehicle = profile?.vehicles.length === 1 ? profile.vehicles[0] : undefined;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const day = moscowDay.format(new Date());
    void Promise.all([api<Booking[]>("bookings", options), api<{ nearest: VisitSlot | null }>(`slots/nearest?day=${day}`, options)])
      .then(([, result]) => setSlot(result.nearest))
      .catch(error => { if (!controller.signal.aborted) { setSlot(null); setError(error.message); } });
    if (viewer?.role === "CLIENT") {
      void api<CustomerCard>("customers/me", options).then(setProfile, () => undefined);
    }
    return () => controller.abort();
  }, [viewer?.role]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !slot) return;
    setPending(true);
    setError("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const saved = await api<Booking>("bookings", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, ...slot, services: [service.id], vehicleId: vehicle?.id }) });
      setBooking(saved);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 409) setSlot(problem.nearest);
      setError(problem instanceof Error ? problem.message : "Не удалось записаться. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return <dialog className="work-quick-dialog" ref={dialog} onClose={onClose} onCancel={event => {
    if (pending) event.preventDefault();
  }} aria-labelledby="quick-service-title">
    <div className="work-quick-head"><h2 id="quick-service-title">{service.name}</h2>
      <button type="button" className="work-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Закрыть</button></div>
    {booking ? <div role="status" className="work-quick-success"><p>Заявка №{booking.id} создана.</p>
      <Link to={`/kabinet/#booking-${booking.id}`} className="work-primary" onClick={onClose}>Открыть заявку</Link></div> : <>
      {slot === undefined && <p role="status">Проверяем свободное время…</p>}
      {slot === null && !error && <p role="status">Ближайшее время пока не найдено.</p>}
      {slot && <form onSubmit={submit}>
        <p>Визит: <strong>{visitLabel(slot.day, slot.time)}</strong></p>
        {!vehicle && <label>Имя<input name="customer" autoComplete="name" defaultValue={profile?.name} required maxLength={70} /></label>}
        {(!vehicle || !profile?.phone) && <label>Телефон<input name="phone" type="tel" autoComplete="tel" defaultValue={profile?.phone ?? ""} required maxLength={24} /></label>}
        {vehicle ? <p>{vehicle.make} {vehicle.model}</p> : <label>Автомобиль<input name="car" required maxLength={80} placeholder="Kia Rio, 2021" /></label>}
        <button type="submit" className="work-primary" disabled={pending}>{pending ? "Записываем…" : "Подтвердить запись"}</button>
      </form>}
      {error && <p className="work-error" role="alert">{error}</p>}
      <Link to={`/zapis/?${new URLSearchParams({ services: service.id })}`} onClick={onClose}>Выбрать другой интервал</Link>
    </>}
  </dialog>;
}
