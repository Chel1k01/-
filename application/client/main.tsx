import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { crmGroups, crmSectionIds, crmSections, crmStartPath, hasCrmSection, roleAccessPath } from "../shared/crm-access";
import { bookingChannels, roleLabels, stages, type Booking, type CustomerCard, type JournalBooking, type PublicService, type ServicePost, type Viewer } from "../shared/services";
import { api, ApiError } from "./api";
import { Estimates } from "./Estimates";
import { Fulfillment, WorkOrder } from "./Fulfillment";
import { Calendar, Reports } from "./Admin";
import { VehicleInstructions } from "./VehicleInstructions";
import { BookingAnchor, BookingChat, Notifications } from "./Communications";
import { carName, CustomerPicker, CustomersDirectory, Garage, ServiceHistory } from "./Customers";
import { useAppointmentSlots, VisitChanges, VisitDate, VisitTimes } from "./AppointmentSlots";
import { RoleSwitcher, Staff } from "./Staff";
import { RoleAccess } from "./RoleAccess";
import { PriceList, ServiceOperatingPage } from "./PriceList";
import { AuditLog, CustomerImport } from "./DataAdministration";
import { rubles } from "./money";
import "../../base.css";
import "../../home.css";
import { journalDate, JournalFilterForm, JournalResults, journalStage, journalStages, type JournalFilters, type JournalRow } from "./JournalWorkspace";
import "./workspace.css";
import { JournalBoard, journalTransitions, type StageTransition } from "./JournalBoard";
import { JournalBookingDialog } from "./JournalBookingDialog";
import { JournalMoveDialog } from "./JournalMoveDialog";
import "./kanban.css";
import "./crm-mobile-dialogs.css";
import { GarageHome } from "./GarageHome";
import { BookingConditions, PrivacyInformation } from "./ServiceInformation";
import { CustomerFooter, CustomerHeader } from "./CustomerShell";
import { ServiceConfigurator, workBookingPath, workDuration, workTotals, type PublicCatalog } from "./ServiceConfigurator";
import { ReviewPage } from "./ReviewPage";
import { AboutService } from "./AboutService";
import { CrmReviews } from "./CrmReviews";
import { FaqPage } from "./FaqPage";
import { CrmQuestions } from "./CrmQuestions";
import { PartsShop, partsShopPath } from "./PartsShop";
import { PartsShopCrm, partsCrmPages } from "./PartsShopCrm";
import { usePageSeo } from "./PageSeo";

const moscowDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });

function CatalogNotice({ entries, error }: PublicCatalog) {
  if (error) return <p className="feedback" role="status">{error}</p>;
  if (!entries) return <p role="status">Загрузка услуг…</p>;
  return entries.length === 0 ? <p>Сейчас нет доступных услуг.</p> : null;
}

function Stage({ booking }: { booking: Booking }) {
  const classes = {
    NEW: "st-new", CONFIRMED: "st-ready", ASSIGNED: "st-agree", DIAGNOSIS: "st-work",
    APPROVAL: "st-agree", ESTIMATE_REJECTED: "st-cancel", WAITING_PARTS: "st-wait", IN_WORK: "st-work",
    READY: "st-ready", PAID: "st-ready", CLOSED: "st-new"
  };
  return <span className={`st ${booking.cancelled ? "st-cancel" : classes[booking.stage]}`}>
    {booking.cancelled ? "Отменена" : stages[booking.stage]}
  </span>;
}

function canCancel(booking: Booking) {
  return !booking.cancelled && !["IN_WORK", "READY", "PAID", "CLOSED"].includes(booking.stage);
}

function CancelBooking({ pending, onCancel }: { pending: boolean; onCancel: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn btn-ghost" disabled={pending} onClick={() => setOpen(true)}>Отменить запись</button>;
  return <form className="assignment-form cancellation-form" onSubmit={event => {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (reason) onCancel(reason);
  }}>
    <label>Причина отмены<input name="reason" required pattern={".*\\S.*"} title="Укажите причину отмены" maxLength={300} autoFocus /></label>
    <button className="btn btn-primary" disabled={pending}>Подтвердить отмену</button>
    <button className="btn btn-ghost" type="button" disabled={pending} onClick={() => setOpen(false)}>Назад</button>
  </form>;
}

function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="page info"><h1>{title}</h1>{children}</section>;
}

function BookingForm({ viewer, catalog, manual = false }: { viewer: Viewer | null; catalog: PublicCatalog; manual?: boolean }) {
  const [query] = useSearchParams();
  const services = catalog.entries;
  const requestedService = query.get("service");
  const picked = requestedService ? services?.find(service => service.id === requestedService) : services?.[0];
  const packageIds = manual ? [] : [...new Set(query.getAll("services"))];
  const hasPackage = packageIds.length > 0;
  const servicePackage = packageIds.flatMap(id => services?.find(service => service.id === id) ?? []);
  const validPackage = !hasPackage || (servicePackage.length === packageIds.length && packageIds.length <= 20);
  const packageTotals = workTotals(servicePackage);
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [profile, setProfile] = useState<CustomerCard>();
  const [manualCustomer, setManualCustomer] = useState<CustomerCard>();
  const [vehicleChoice, setVehicleChoice] = useState<string>();
  const allowed = manual ? hasCrmSection(viewer, "manualBooking") : !viewer || viewer.role === "CLIENT";
  const requestedDay = manual ? null : query.get("day");
  const requestedTime = manual ? null : query.get("time");
  const today = moscowDay.format(new Date());
  const parsedDay = requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) ? new Date(`${requestedDay}T00:00:00Z`) : null;
  const validDay = requestedDay && requestedDay >= today && parsedDay && Number.isFinite(parsedDay.getTime()) && parsedDay.toISOString().slice(0, 10) === requestedDay;
  const initialDay = validDay ? requestedDay : moscowDay.format(new Date(Date.now() + 86_400_000));
  const initialTime = validDay && requestedTime && /^(?:[01]\d|2[0-3]):00$/.test(requestedTime) ? requestedTime : "";
  const picker = useAppointmentSlots(initialDay, allowed, initialTime);
  const card = manual ? manualCustomer : profile;
  const requestedVehicle = query.get("vehicle");
  const selection = vehicleChoice ?? String(card?.vehicles.find(car => String(car.id) === requestedVehicle)?.id ?? card?.vehicles[0]?.id ?? "");
  const vehicle = card?.vehicles.find(car => String(car.id) === selection);

  useEffect(() => {
    if (!allowed) return;
    if (manual) { setReady(true); return; }
    const controller = new AbortController();
    const options = { signal: controller.signal };
    api<Booking[]>("bookings", options).then(() => setReady(true))
      .catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    if (viewer?.role === "CLIENT") api<CustomerCard>("customers/me", options).then(setProfile)
      .catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    return () => controller.abort();
  }, [allowed, manual, viewer?.role]);
  useEffect(() => setVehicleChoice(undefined), [manualCustomer?.id, requestedVehicle]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!picker.valid || !validPackage) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setPending(true);
    try {
      const booking = await api<Booking>(manual ? "bookings/manual" : "bookings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, services: hasPackage ? packageIds : undefined, day: picker.day, time: picker.time, vehicleId: vehicle?.id, customerId: manualCustomer?.id })
      });
      for (const name of ["customer", "phone", "car", "comment"]) {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.value = "";
      }
      setStatus(`Заявка №${booking.id} создана. Она доступна ${manual ? "в журнале" : "в разделе «Мои заявки»"}.`);
      picker.reload();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) picker.reload(error.nearest);
      setStatus(error instanceof Error ? error.message : "Не удалось создать заявку.");
    } finally {
      setPending(false);
    }
  }

  if (!allowed) return <Info title={manual ? "Ручная запись" : "Онлайн-запись"}>
    <p>{manual ? "Ручная запись доступна мастеру-приёмщику." : "Онлайн-запись доступна клиентам."}</p>
  </Info>;

  return <section className="page booking-page slots"><h1>{manual ? "Ручная запись" : "Онлайн-запись"}</h1>
    <p className="sub">Время визита указано по Москве.</p>
    <CatalogNotice {...catalog} />
    <form onSubmit={submit} key={hasPackage ? JSON.stringify(packageIds) : requestedService ?? ""}>
      {manual && <CustomerPicker initial={query.get("customer")} selected={manualCustomer} onPick={setManualCustomer}
        canOpenDirectory={hasCrmSection(viewer, "customers")} />}
      {card && (manual || card.vehicles.length > 0) && <label>Автомобиль<select value={selection} onChange={event => setVehicleChoice(event.target.value)} required={manual}>
        <option value="" disabled={manual}>{manual ? "Выберите автомобиль" : "Указать автомобиль вручную"}</option>
        {card.vehicles.map(car => <option key={car.id} value={car.id}>{carName(car)}</option>)}
      </select></label>}
      {manual && <label>Канал обращения<select name="channel" required defaultValue="PHONE">
        {(["PHONE", "MESSENGER", "IN_PERSON"] as const).map(channel => <option key={channel} value={channel}>{bookingChannels[channel]}</option>)}
      </select></label>}
      {!manual && viewer?.role === "CLIENT" && <Link to="/garazh/">Карточка клиента и мои автомобили</Link>}
      {hasPackage && <section className="garage-booking-package" aria-labelledby="garage-booking-package-title">
        <h2 id="garage-booking-package-title">Выбранные работы</h2>
        {services && (validPackage ? <>
          <ul>{servicePackage.map(service => <li key={service.id}>{service.name}</li>)}</ul>
          <p>Ориентир от {rubles.format(packageTotals.work + packageTotals.parts)} · {workDuration(packageTotals.duration)}. Точную смету согласуем после осмотра.</p>
        </> : <p role="alert">Часть работ недоступна или превышен лимит набора. Выберите услуги заново.</p>)}
        <Link to={workBookingPath(servicePackage, "/uslugi/")}>Изменить набор</Link>
      </section>}
      <div className="fields">
        {!hasPackage && <label>Услуга<select name="service" key={picked?.id ?? ""} required defaultValue={picked?.id ?? ""}>
          <option value="" disabled>Выберите услугу</option>
          {services?.map(service => <option value={service.id} key={service.id}>{service.name}</option>)}
        </select></label>}
        <VisitDate picker={picker} />
      </div>
      <VisitTimes picker={picker} />
      {!manual && !vehicle && <div className="fields"><label>Имя<input name="customer" defaultValue={profile?.name} autoComplete="name" maxLength={70} required /></label><label>Телефон<input name="phone" type="tel" defaultValue={profile?.phone ?? ""} autoComplete="tel" maxLength={24} required /></label></div>}
      {!manual && !vehicle && <label>Автомобиль<input name="car" maxLength={80} required placeholder="Например, Kia Rio" /></label>}
      {!manual && vehicle && !profile?.phone && <label>Телефон для связи<input name="phone" type="tel" autoComplete="tel" maxLength={24} required /></label>}
      <label>Комментарий<textarea name="comment" maxLength={500} rows={2} /></label>
      <button className="btn btn-primary" disabled={!services?.length || !ready || !picker.valid || !validPackage || pending || (manual && (!manualCustomer?.phone || !vehicle))}>{manual ? "Создать заявку" : "Отправить заявку"}</button>
      <p className="feedback" role="status">{status}</p>
    </form>
    {(!manual || hasCrmSection(viewer, "journal")) &&
      <Link to={manual ? "/zhurnal/" : "/kabinet/"}>{manual ? "Перейти к журналу заявок" : "Перейти к моим заявкам"}</Link>}
  </section>;
}

function Account({ viewer }: { viewer: Viewer | null }) {
  const [bookings, setBookings] = useState<Booking[]>();
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState<number>();
  useEffect(() => {
    const controller = new AbortController();
    api<Booking[]>("bookings", { signal: controller.signal }).then(setBookings)
      .catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    const timer = window.setInterval(() => {
      api<Booking[]>("bookings", { signal: controller.signal }).then(setBookings).catch(() => {});
    }, 15_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  async function cancel(id: number, reason: string) {
    setPending(id);
    try {
      await api(`bookings/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      setBookings(current => current?.map(booking => booking.id === id ? { ...booking, cancelled: true } : booking));
      setStatus(`Заявка №${id} отменена.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось отменить заявку.");
    } finally {
      setPending(undefined);
    }
  }

  return <Info title="Мои заявки">
    {viewer?.role === "CLIENT"
      ? <p className="muted">Заявки вашей учётной записи. <Link to="/garazh/">Мои автомобили</Link></p>
      : <p className="muted">Заявки текущего браузера. <Link to="/vhod/">Войдите</Link>, чтобы открывать их на других устройствах.</p>}
    <p className="feedback" role="status">{status}</p>
    <div aria-live="polite">{bookings?.filter(booking => booking.stage === "READY" && !booking.cancelled).map(booking =>
      <p className="ready-notice" key={booking.id}>Автомобиль по заявке №{booking.id} готов к выдаче.</p>
    )}</div>
    <div id="requests">
      {bookings?.length === 0 && <p>Здесь появится ваша первая запись.</p>}
      {bookings?.map(booking => <article className="request" key={booking.id}>
        <BookingAnchor id={booking.id} />
        <div><h3>Заявка №{booking.id} · {booking.serviceName}</h3>
          <p>{new Date(`${booking.day}T00:00:00`).toLocaleDateString("ru-RU")} · {booking.time} · {booking.car}</p>
          <Stage booking={booking} />
          {booking.vehicleId && <p><Link to={`/istoriya/${booking.vehicleId}/`}>История автомобиля</Link></p>}
        </div>
        {canCancel(booking) && Date.parse(`${booking.day}T${booking.time}:00+03:00`) > Date.now() &&
          <CancelBooking pending={pending !== undefined} onCancel={reason => void cancel(booking.id, reason)} />}
        <VisitChanges booking={booking} onChange={updated => {
          setBookings(current => current?.map(item => item.id === updated.id ? updated : item));
        }} />
        <Estimates booking={booking} viewer={viewer} onStage={stage => {
          setBookings(current => current?.map(item => item.id === booking.id ? { ...item, stage } : item));
        }} />
        <Fulfillment booking={booking} viewer={viewer} onStage={stage => {
          setBookings(current => current?.map(item => item.id === booking.id ? { ...item, stage } : item));
        }} />
        {viewer?.role === "CLIENT" && <BookingChat id={booking.id} />}
      </article>)}
    </div>
    <Link className="btn btn-primary" to="/zapis/">Новая запись</Link>
  </Info>;
}

function SignIn({ setViewer }: { setViewer: (viewer: Viewer) => void }) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [challengedEmail, setChallengedEmail] = useState<string>();
  const emailField = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const next = query.get("next");
  const returnPaths = ["/o-servise/#ostavit-otzyv", "/otzyv/", partsShopPath + "?view=garage", partsShopPath + "?view=orders"];
  const clientDestination = next && returnPaths.includes(next) ? next : "/kabinet/";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const submittedEmail = String(form.get("email") ?? "").trim().toLowerCase();
    setPending(true);
    setStatus("");
    try {
      const viewer = await api<Viewer>(`account/${register ? "register" : "login"}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(form), consent: form.has("consent") })
      });
      setViewer(viewer);
      navigate(viewer.role === "CLIENT" ? clientDestination : crmStartPath(viewer));
    } catch (error) {
      if (emailField.current?.value.trim().toLowerCase() !== submittedEmail) return;
      if (!register && error instanceof ApiError && error.status === 412) setChallengedEmail(submittedEmail);
      setStatus(error instanceof Error ? error.message : "Не удалось войти.");
    } finally {
      setPending(false);
    }
  }

  return <section className="page booking-page slots"><h1>{register ? "Регистрация клиента" : "Вход"}</h1>
    <form key={String(register)} onSubmit={submit}>
      {register && <label>Имя<input name="name" autoComplete="name" maxLength={70} required /></label>}
      <label>Электронная почта<input ref={emailField} name="email" type="email" autoComplete="username" maxLength={254} required
        onChange={event => {
          if (challengedEmail && event.currentTarget.value.trim().toLowerCase() !== challengedEmail) {
            setChallengedEmail(undefined);
            setStatus("");
          }
        }} /></label>
      <label>Пароль<input name="password" type="password" autoComplete={register ? "new-password" : "current-password"} minLength={register ? 8 : undefined} maxLength={128} required /></label>
      {!register && challengedEmail && <label>Код из приложения-аутентификатора<input name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required autoFocus /></label>}
      {register && <label className="consent"><input type="checkbox" name="consent" required /><span>Согласен на обработку персональных данных. <Link to="/politika-konfidencialnosti/">Как используются данные</Link></span></label>}
      <button className="btn btn-primary" disabled={pending}>{register ? "Создать учётную запись" : "Войти"}</button>
      <p role="status" className="feedback">{status}</p>
    </form>
    <button className="btn btn-ghost auth-toggle" disabled={pending} onClick={() => { setRegister(!register); setChallengedEmail(undefined); setStatus(""); }}>
      {register ? "У меня есть учётная запись" : "Зарегистрироваться"}
    </button>
  </section>;
}

type Assignment = Booking & { post: string | null; comment: string };
type Mechanic = NonNullable<JournalBooking["mechanic"]>;
type JournalEntry = JournalBooking | Assignment;
type JournalPage = { records: JournalEntry[]; nextCursor: number | null; selected: JournalEntry | null; laneTotals?: Record<string, number> };
type JournalMove = { entry: JournalRow; transition: StageTransition };

function Journal({ viewer }: { viewer: Viewer | null }) {
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const view = query.get("view") === "list" ? "list" : "board";
  const linkedId = Number(/^#(?:chat|booking|assign|estimate|fulfillment)-(\d+)$/.exec(hash)?.[1]) || undefined;
  const [page, setPage] = useState<JournalPage>();
  const [filters, setFilters] = useState<JournalFilters>({});
  const [cursors, setCursors] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [servicePosts, setServicePosts] = useState<ServicePost[]>([]);
  const [error, setError] = useState("");
  const [cardError, setCardError] = useState("");
  const [loadedLink, setLoadedLink] = useState<number>();
  const [move, setMove] = useState<JournalMove>();
  const [moveError, setMoveError] = useState("");
  const [moveNotice, setMoveNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const isMechanic = viewer?.role === "MECHANIC";
  const isAdmin = viewer?.role === "ADMIN";
  const canRead = hasCrmSection(viewer, "journal");
  const cursor = cursors.at(-1);
  const listedEntry = page?.records.find(entry => entry.id === linkedId);
  const selected = listedEntry ?? (page?.selected?.id === linkedId ? page?.selected : undefined);
  const assignmentId = selected?.stage === "CONFIRMED" || selected?.stage === "ASSIGNED" ? selected.id : undefined;

  useEffect(() => {
    if (!isAdmin || move || !assignmentId || hash !== `#assign-${assignmentId}`) return;
    document.getElementById(`assign-${assignmentId}`)?.querySelector("select")?.focus();
  }, [assignmentId, hash, isAdmin, move]);

  useEffect(() => setCardError(""), [linkedId]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    const path = isMechanic ? "assignments" : "journal";
    const params = new URLSearchParams({ view: "workspace" });
    if (view === "board") params.set("board", "recent");
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    if (linkedId) params.set("booking", String(linkedId));
    if (cursor && view === "list") params.set("before", String(cursor));
    setLoading(true);
    api<JournalPage>(`${path}?${params}`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) { setPage(result); setError(""); }
    })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) { setLoadedLink(linkedId); setLoading(false); } });
    return () => controller.abort();
  }, [canRead, isMechanic, linkedId, revision, filters, cursor, view]);

  useEffect(() => {
    if (!isAdmin || !canRead) return;
    const controller = new AbortController();
    api<Mechanic[]>("mechanics", { signal: controller.signal }).then(setMechanics)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    api<ServicePost[]>("journal/posts", { signal: controller.signal }).then(posts => setServicePosts(posts.filter(post => post.active)))
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [canRead, isAdmin, revision]);

  function changeFilters(next: JournalFilters) {
    setCursors([]);
    setError("");
    setMoveNotice("");
    setFilters(next);
  }

  function refresh() {
    setError("");
    setRevision(value => value + 1);
  }

  function applyBookingChange(updated: Partial<Booking> & { id: number }) {
    setPage(current => {
      if (!current) return current;
      const records = current.records.map(item => item.id === updated.id ? { ...item, ...updated } : item);
      const selectedRow = current.selected?.id === linkedId ? current.selected : records.find(item => item.id === linkedId) ?? null;
      return {
        ...current,
        records: filters.stage ? records.filter(item => journalStage(item) === filters.stage) : records,
        selected: selectedRow?.id === updated.id ? { ...selectedRow, ...updated } : selectedRow
      };
    });
    setRevision(value => value + 1);
  }

  async function updateAssignment(id: number, fields: FormData) {
    setCardError("");
    setPending(true);
    try {
      await api(`bookings/${id}/stage`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "assign", mechanicId: Number(fields.get("mechanicId")), postId: fields.get("postId") })
      });
      setRevision(value => value + 1);
    } catch (error) {
      setCardError(error instanceof Error ? error.message : "Не удалось обновить заявку.");
      setRevision(value => value + 1);
    } finally {
      setPending(false);
    }
  }

  async function cancel(id: number, reason: string) {
    setPending(true);
    setCardError("");
    try {
      await api(`bookings/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      setRevision(value => value + 1);
    } catch (error) {
      setCardError(error instanceof Error ? error.message : "Не удалось отменить запись.");
    } finally {
      setPending(false);
    }
  }

  function requestMove(entry: JournalRow, transition: StageTransition) {
    if (pending) return;
    setCardError("");
    setMoveError("");
    setMoveNotice("");
    setMove({ entry, transition });
  }

  async function submitMove(fields: FormData) {
    if (!move || pending) return;
    const { entry, transition: { action, stage } } = move;
    if (action === "estimate" || action === "parts" || action === "decision") {
      setMove(undefined);
      navigate({ search, hash: `#${action === "parts" ? "fulfillment" : "estimate"}-${entry.id}` });
      return;
    }
    const path = `bookings/${entry.id}`;
    const headers = { "Content-Type": "application/json" };
    setPending(true);
    setMoveError("");
    try {
      if (action === "cancel") {
        await api(path, { method: "DELETE", headers, body: JSON.stringify({ reason: fields.get("reason") }) });
      } else if (action === "pay") {
        await api(`${path}/payment`, { method: "POST", headers, body: JSON.stringify({ method: fields.get("method") }) });
      } else {
        const day = fields.get("day");
        const time = fields.get("time");
        const reschedule = (action === "confirm" || action === "assign") && day && time && (day !== entry.day || time !== entry.time);
        await api(`${path}/stage`, { method: "PATCH", headers, body: JSON.stringify({
          action,
          ...(action === "assign" && { mechanicId: Number(fields.get("mechanicId")), postId: fields.get("postId") }),
          ...(reschedule && { day, time, reason: fields.get("reason"), version: entry.scheduleVersion })
        }) });
      }
      setMove(undefined);
      setMoveNotice(`Заявка №${entry.id} · ${journalStages[stage]}`);
      setRevision(value => value + 1);
    } catch (error) {
      setMoveError(error instanceof Error ? error.message : "Не удалось переместить заявку.");
    } finally {
      setPending(false);
    }
  }

  if (!viewer) return <Info title="Журнал заявок"><p><Link to="/vhod/">Войдите</Link> под учётной записью сотрудника.</p></Info>;
  if (!canRead) return <Info title="Журнал заявок"><p>Журнал доступен сотрудникам сервиса.</p></Info>;
  return <section className="journal" aria-labelledby="journal-title">
    <header className="journal-title">
      <h1 id="journal-title">{isMechanic ? "Мои назначения" : "Журнал заявок"}</h1>
      {hasCrmSection(viewer, "manualBooking") && <Link className="crm-button crm-button--primary" to="/ruchnaya-zapis/">Создать заявку</Link>}
    </header>
    <JournalFilterForm filters={filters} mechanic={isMechanic} onChange={changeFilters} />
    {error && <p className="journal-error" role="alert">{error}</p>}
    <p className="journal-move-notice" role="status">{moveNotice}</p>
    <div className="journal-grid">
      <section className="journal-panel" aria-label="Результаты поиска" aria-busy={loading}>
        <div className="journal-panel-bar">
          <nav className="journal-views" aria-label="Представление заявок">
            <Link to={{ search: "?view=list", hash }} aria-current={view === "list" ? "page" : undefined}>Список</Link>
            <Link to={{ search: "?view=board", hash }} aria-current={view === "board" ? "page" : undefined}>Доска</Link>
          </nav>
          <span className="journal-count" role="status">{loading ? "Обновляем…" : page && (page.laneTotals
            ? `Заявок: ${Object.values(page.laneTotals).reduce((sum, count) => sum + count, 0)}`
            : `На странице: ${page.records.length}`)}</span>
          <button className="crm-button crm-button--plain" disabled={pending || loading} onClick={refresh}>Обновить</button>
        </div>
        {page && (view === "board"
          ? <JournalBoard entries={page.records} search={search} selectedId={linkedId} role={viewer.role} filters={filters} laneTotals={page.laneTotals}
              busy={pending || loading} onRequestMove={requestMove} />
          : <JournalResults entries={page.records} search={search} selectedId={linkedId} mechanic={isMechanic} renderStage={entry => <Stage booking={entry} />} />)}
        {view === "list" && (cursors.length > 0 || page?.nextCursor) && <nav className="journal-pagination" aria-label="Страницы заявок">
          <button className="crm-button crm-button--plain" disabled={loading || !cursors.length} onClick={() => {
            setError(""); setCursors(current => current.slice(0, -1));
          }}>Назад</button>
          <span>Страница {cursors.length + 1}</span>
          <button className="crm-button crm-button--plain" disabled={loading || !page?.nextCursor} onClick={() => {
            const next = page?.nextCursor;
            if (next) { setError(""); setCursors(current => [...current, next]); }
          }}>Далее</button>
        </nav>}
      </section>
    </div>
    {linkedId && !move && <JournalBookingDialog key={linkedId} id={linkedId} title={selected?.car}
      onClose={() => navigate({ search, hash: "" })}>
      {cardError && <p className="journal-error" role="alert">{cardError}</p>}
      {selected ? renderDetails(selected, viewer) :
        <p className="journal-secondary" role="status">{loading || loadedLink !== linkedId ? "Загружаем заявку…" : error || "Заявка недоступна."}</p>}
    </JournalBookingDialog>}
    {move && <JournalMoveDialog key={`${move.entry.id}:${move.transition.action}`} entry={move.entry} transition={move.transition}
      mechanics={mechanics} posts={servicePosts} busy={pending} error={moveError}
      onClose={() => { if (!pending) setMove(undefined); }} onConfirm={fields => void submitMove(fields)} />}
  </section>;

  function renderDetails(entry: JournalEntry, viewer: Viewer) {
    const transitions = journalTransitions(entry, viewer.role).filter(item => viewer.role === "ADMIN" ?
      item.action !== "assign" : ["confirm", "diagnose", "complete", "close"].includes(item.action));
    return <>
      <BookingAnchor id={entry.id} />
      <dl className="journal-facts">
        <dt>Визит</dt><dd>{journalDate(entry.day)} · {entry.time}</dd>
        <dt>Работы</dt><dd>{entry.serviceName}</dd>
        <dt>Статус</dt><dd><Stage booking={entry} /></dd>
        {"customer" in entry && <><dt>Клиент</dt><dd>{entry.customer}<span className="journal-secondary">{entry.phone}</span></dd></>}
        {"channel" in entry && <><dt>Канал</dt><dd>{bookingChannels[entry.channel]}</dd></>}
        {entry.post && <><dt>Пост</dt><dd>{entry.post}{"mechanic" in entry && entry.mechanic ? ` · ${entry.mechanic.name}` : ""}</dd></>}
        {entry.comment && <><dt>Комментарий</dt><dd>{entry.comment}</dd></>}
      </dl>
      {entry.vehicleId && <Link className="journal-history" to={`/istoriya/${entry.vehicleId}/`}>История автомобиля</Link>}
      {transitions.length > 0 && <div className="card-actions">
        {transitions.map(transition => <button key={transition.action} className={transition.action === "cancel" ? "btn btn-ghost" : "btn btn-primary"}
          disabled={pending} onClick={() => requestMove(entry, transition)}>{transition.label}</button>)}
      </div>}
      {canCancel(entry) && viewer.role === "RECEPTIONIST" && (!("cancellable" in entry) || entry.cancellable !== false) &&
        <CancelBooking pending={pending} onCancel={reason => void cancel(entry.id, reason)} />}
      {(viewer.role === "RECEPTIONIST" || viewer.role === "ADMIN") && <VisitChanges booking={entry} staff onChange={applyBookingChange} />}
      {!entry.cancelled && isAdmin && "mechanic" in entry && (entry.stage === "CONFIRMED" || entry.stage === "ASSIGNED") &&
        <form className="assignment-form" id={`assign-${entry.id}`} key={`${entry.postId}:${entry.mechanic?.id}:${servicePosts.map(post => post.id).join(",")}`} onSubmit={event => {
          event.preventDefault(); void updateAssignment(entry.id, new FormData(event.currentTarget));
        }}>
          <label>Механик<select name="mechanicId" defaultValue={entry.mechanic?.id ?? ""} required>
            <option value="" disabled>Выберите механика</option>
            {mechanics.map(mechanic => <option key={mechanic.id} value={mechanic.id}>{mechanic.name}</option>)}
          </select></label>
          <label>Пост<select name="postId" defaultValue={servicePosts.some(post => post.id === entry.postId) ? entry.postId ?? "" : ""} required>
            <option value="" disabled>{servicePosts.length ? "Выберите пост" : "Нет доступных постов"}</option>
            {servicePosts.map(post => <option key={post.id} value={post.id}>{post.name}</option>)}
          </select></label>
          <button className="btn btn-primary" disabled={pending || !mechanics.length || !servicePosts.length}>{entry.stage === "ASSIGNED" ? "Изменить назначение" : "Назначить"}</button>
        </form>}
      <Estimates booking={entry} viewer={viewer} onStage={stage => applyBookingChange({ id: entry.id, stage })} />
      <Fulfillment booking={entry} viewer={viewer} onStage={stage => applyBookingChange({ id: entry.id, stage })} />
      {viewer.role === "RECEPTIONIST" && "chatAvailable" in entry && entry.chatAvailable && <BookingChat id={entry.id} />}
    </>;
  }
}

const workplacePaths = new Set([...crmSectionIds.map(id => crmSections[id].path.split("/")[1]), roleAccessPath.split("/")[1],
  "istoriya", "zakaz-naryad", "spravochniki"]);
const partsCrmSections = Object.keys(partsCrmPages) as (keyof typeof partsCrmPages)[];

function WorkplaceNavigation({ viewer, open, onNavigate }: { viewer: Viewer; open: boolean; onNavigate: () => void }) {
  return <aside className="workplace-side" id="workplace-navigation" data-open={open}>
    <nav aria-label="Разделы CRM">
      {Object.entries(crmGroups).map(([group, groupTitle]) => {
        const links = crmSectionIds.filter(id => crmSections[id].group === group && hasCrmSection(viewer, id));
        const editRoles = group === "administration" && viewer.role === "ADMIN";
        if (!links.length && !editRoles) return null;
        const labelId = `workplace-nav-${group}`;
        return <div className="workplace-nav-group" role="group" aria-labelledby={labelId} key={group}>
          <h2 id={labelId}>{groupTitle}</h2>
          <ul>
            {links.map(id => <li key={id}><NavLink to={crmSections[id].path} onClick={onNavigate}>
              {id === "journal" && viewer.role === "MECHANIC" ? "Мои назначения" : crmSections[id].title}
            </NavLink></li>)}
            {editRoles && <li><NavLink to={roleAccessPath} onClick={onNavigate}>Права ролей</NavLink></li>}
          </ul>
        </div>;
      })}
    </nav>
  </aside>;
}

function App() {
  const { pathname, hash, search } = useLocation();
  usePageSeo(pathname, search);
  const previousPath = useRef(pathname);
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const workplaceMenu = useRef<HTMLButtonElement>(null);
  const [workplaceMenuOpen, setWorkplaceMenuOpen] = useState(false);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [authStatus, setAuthStatus] = useState("");
  const [catalog, setCatalog] = useState<PublicCatalog>({});
  const normalizedPath = pathname.toLowerCase().replace(/\/?$/, "/");
  const activeSection = crmSectionIds.find(id => crmSections[id].path === normalizedPath);
  const workplace = viewer && viewer.role !== "CLIENT" && workplacePaths.has(normalizedPath.split("/")[1]) ? viewer : null;
  const blockedSection = viewer && activeSection && !hasCrmSection(viewer, activeSection) ? activeSection : undefined;
  useEffect(() => { setWorkplaceMenuOpen(false); }, [pathname, workplace?.role]);
  useEffect(() => {
    if (!workplaceMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setWorkplaceMenuOpen(false);
      workplaceMenu.current?.focus();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [workplaceMenuOpen]);
  useEffect(() => {
    const controller = new AbortController();
    api<{ account: Viewer | null }>("account", { signal: controller.signal }).then(result => setViewer(result.account))
      .catch(error => { if (!controller.signal.aborted) setAuthStatus(error.message); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!workplace) return;
    const request = new AbortController();
    function syncAccess() {
      void api<{ account: Viewer | null }>("account", { signal: request.signal }).then(({ account }) => {
        if (!request.signal.aborted) setViewer(account);
      }).catch(() => undefined);
    }
    window.addEventListener("focus", syncAccess);
    const timer = window.setInterval(syncAccess, 15_000);
    return () => { request.abort(); window.removeEventListener("focus", syncAccess); window.clearInterval(timer); };
  }, [workplace?.id, workplace?.role]);
  useEffect(() => {
    const sameJournal = previousPath.current === pathname && pathname.replace(/\/$/, "") === "/zhurnal";
    previousPath.current = pathname;
    if (!hash && !sameJournal) window.scrollTo(0, 0);
  }, [pathname, hash]);
  useEffect(() => {
    if (!["", "/uslugi", "/zapis", "/ruchnaya-zapis"].includes(pathname.replace(/\/$/, ""))) return;
    const controller = new AbortController();
    api<PublicService[]>("services", { signal: controller.signal }).then(entries => setCatalog({ entries }))
      .catch(error => { if (!controller.signal.aborted) setCatalog({ error: error.message }); });
    return () => controller.abort();
  }, [pathname]);
  async function logout() {
    try {
      await api("account/logout", { method: "POST" });
      setViewer(null);
      setAuthStatus("");
      navigate("/");
    } catch (error) {
      setAuthStatus(error instanceof Error ? error.message : "Не удалось выйти.");
    }
  }
  async function refreshAccount() {
    try {
      const { account } = await api<{ account: Viewer | null }>("account");
      setViewer(account);
      if (!account) navigate("/vhod/");
    } catch (error) {
      setAuthStatus(error instanceof Error ? error.message : "Не удалось обновить учётную запись.");
    }
  }
  const sessionKey = viewer ? `${viewer.id}:${viewer.role}` : "guest";
  function switchRole(next: Viewer) {
    setViewer(next);
    navigate(crmStartPath(next));
  }
  return <>
    {workplace ? <header className="top workplace-top" onClickCapture={event => {
      if (!workplaceMenu.current?.getClientRects().length || !(event.target instanceof Element)) return;
      const summary = event.target.closest("summary");
      if (!summary && !event.target.closest(".workplace-nav-toggle")) return;
      for (const panel of event.currentTarget.querySelectorAll<HTMLDetailsElement>("details[open]")) {
        if (panel !== summary?.parentElement) panel.open = false;
      }
      if (summary) setWorkplaceMenuOpen(false);
    }}>
      <button className="workplace-nav-toggle" type="button" ref={workplaceMenu} aria-label="Разделы CRM"
        aria-controls="workplace-navigation" aria-expanded={workplaceMenuOpen} onClick={() => setWorkplaceMenuOpen(open => !open)}>
        <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d={workplaceMenuOpen ? "M6 6l12 12M18 6 6 18" : "M4 6h16M4 12h16M4 18h16"} />
        </svg>
      </button>
      <Link className="logo" to="/">АвтоКонтур CRM</Link>
      <div className="workplace-role">
        {workplace.roles.includes("ADMIN") ?
          <RoleSwitcher key={`${sessionKey}:${pathname}`} viewer={workplace} onSwitch={switchRole} /> :
          roleLabels[workplace.role]}
      </div>
      <div className="right">
        <button className="auth-logout" onClick={() => void logout()}>Выйти</button>
        {hasCrmSection(workplace, "journal") && <Notifications key={sessionKey} role={workplace.role} iconOnly />}
      </div>
    </header> : <CustomerHeader viewer={viewer} onLogout={() => void logout()} />}
    <main className={workplace ? "workplace" : undefined}>
      {workplace && <WorkplaceNavigation viewer={workplace} open={workplaceMenuOpen} onNavigate={() => setWorkplaceMenuOpen(false)} />}
      <div className={workplace ? "workplace-content" : "public-content public-content--garage"}>
      {authStatus && <p className="info feedback" role="status">{authStatus}</p>}
      {blockedSection ? <Info title={crmSections[blockedSection].title}><p>Раздел недоступен для этой роли.</p></Info> : <Routes>
        <Route path="/" element={<GarageHome {...catalog} viewer={viewer} />} />
        <Route path="/uslugi/" element={<ServiceConfigurator {...catalog} viewer={viewer} full />} />
        <Route path="/ceny/" element={<Navigate to={{ pathname: "/uslugi/", hash, search }} replace />} />
        <Route path="/zapis/" element={<BookingForm key={`${viewer?.id ?? "guest"}:${query.get("day") ?? ""}:${query.get("time") ?? ""}`} viewer={viewer} catalog={catalog} />} />
        <Route path="/ruchnaya-zapis/" element={<BookingForm key={`manual-${viewer?.id ?? "guest"}`} viewer={viewer} catalog={catalog} manual />} />
        <Route path="/kabinet/" element={<Account key={viewer?.id ?? "guest"} viewer={viewer} />} />
        <Route path="/garazh/" element={<Garage key={viewer?.id ?? "guest"} viewer={viewer} />} />
        <Route path="/klienty/" element={<CustomersDirectory key={viewer?.id ?? "guest"} viewer={viewer} />} />
        <Route path="/istoriya/:id/" element={<ServiceHistory />} />
        <Route path="/vhod/" element={<SignIn setViewer={setViewer} />} />
        <Route path="/zhurnal/" element={<Journal key={sessionKey} viewer={viewer} />} />
        <Route path="/voprosy-klientov/" element={<CrmQuestions key={sessionKey} viewer={viewer} />} />
        <Route path="/otzyvy-klientov/" element={<CrmReviews key={sessionKey} viewer={viewer} />} />
        <Route path="/magazin-crm/" element={<Navigate to={partsCrmPages.orders.path} replace />} />
        {partsCrmSections.map(section => <Route key={section} path={partsCrmPages[section].path}
          element={<PartsShopCrm key={`${sessionKey}:${section}`} viewer={viewer} section={section} />} />)}
        <Route path="/magazin-crm/zapchasti-dlya-smet/" element={<Navigate to={partsCrmPages.parts.path} replace />} />
        <Route path="/kalendar/" element={<Calendar viewer={viewer} />} />
        <Route path="/otchety/" element={<Reports viewer={viewer} />} />
        <Route path="/sotrudniki/" element={<Staff key={sessionKey} viewer={viewer} onCurrentChanged={() => void refreshAccount()} />} />
        <Route path={roleAccessPath} element={<RoleAccess key={sessionKey} viewer={viewer} onSaved={() => void refreshAccount()} />} />
        <Route path="/spravochniki/" element={<Navigate to="/instruktsii/" replace />} />
        <Route path="/instruktsii/" element={<VehicleInstructions key={sessionKey} viewer={viewer} />} />
        <Route path="/prays-list/" element={<PriceList key="work-prices" viewer={viewer} />} />
        <Route path="/posty/" element={<ServiceOperatingPage key="posts" viewer={viewer} settings="posts" />} />
        <Route path="/grafik-raboty/" element={<ServiceOperatingPage key="schedule" viewer={viewer} settings="schedule" />} />
        <Route path="/zhurnal-deystviy/" element={<AuditLog key={sessionKey} viewer={viewer} />} />
        <Route path="/import/" element={<CustomerImport key={sessionKey} viewer={viewer} />} />
        <Route path={partsShopPath} element={<PartsShop key={sessionKey} viewer={viewer} />} />
        <Route path="/zakaz-naryad/:id/" element={<WorkOrder />} />
        <Route path="/faq/" element={<FaqPage />} />
        <Route path="/o-servise/" element={<AboutService viewer={viewer} />} />
        <Route path="/kontakty/" element={<Navigate to="/#kontakty" replace />} />
        <Route path="/otzyv/" element={<ReviewPage key={sessionKey} viewer={viewer} />} />
        <Route path="/usloviya-zapisi/" element={<BookingConditions />} />
        <Route path="/politika-konfidencialnosti/" element={<PrivacyInformation />} />
      </Routes>}
      </div>
    </main>
    {workplace ? <footer className="workplace-footer">
      <span>АвтоКонтур</span>
      <nav aria-label="Информация о сайте">
        <Link to="/usloviya-zapisi/">Условия записи</Link>
        <Link to="/politika-konfidencialnosti/">Персональные данные</Link>
      </nav>
    </footer> : <CustomerFooter homeCatalogReady={pathname === "/" && (catalog.entries !== undefined || catalog.error !== undefined)} />}
  </>;
}

createRoot(document.getElementById("root")!).render(<BrowserRouter><App /></BrowserRouter>);
