import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { movableStages, stages, type Booking, type Viewer } from "../shared/services";
import { api } from "./api";
import { VisitChanges, visitLabel } from "./AppointmentSlots";
import { BookingChat } from "./Communications";
import { Estimates } from "./Estimates";
import { Fulfillment } from "./Fulfillment";
import { publicAsset } from "./pages-mode";
import "./my-bookings.css";

const shortDay = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" });
const stepByStage: Record<Booking["stage"], number> = {
  NEW: 0, CONFIRMED: 0, ASSIGNED: 0, DIAGNOSIS: 1, APPROVAL: 1, ESTIMATE_REJECTED: 1,
  WAITING_PARTS: 2, WAITING_REPAIR: 2, IN_WORK: 2, READY: 3, PAID: 3, CLOSED: 3
};
const visitSteps = [
  { title: "Заявка", description: "Запись и подготовка к визиту.", photo: "sorento-workshop", alt: "Автомобиль в боксе сервиса" },
  { title: "Осмотр", description: "Диагностика, результаты осмотра и согласование сметы.", photo: "journey-inspection", alt: "Механик осматривает автомобиль" },
  { title: "Ремонт", description: "Подготовка запчастей и выполнение согласованных работ.", photo: "journey-service", alt: "Механик работает с тормозным узлом" },
  { title: "Выдача", description: "Готовность автомобиля, оплата и заказ-наряд.", photo: "journey-pickup", alt: "Мастер возвращает ключи от автомобиля" }
] as const;

function BookingStatus({ booking }: { booking: Booking }) {
  return <span className="my-booking-status" data-status={booking.cancelled ? "CANCELLED" : booking.stage}>
    {booking.cancelled ? "Отменена" : booking.stage === "READY" ? "Готова к выдаче" : stages[booking.stage]}
  </span>;
}

function BookingProgress({ booking }: { booking: Booking }) {
  const [picked, setPicked] = useState<number>();
  const [hovered, setHovered] = useState<number>();
  const [focused, setFocused] = useState<number>();
  const progressId = useId();
  const current = stepByStage[booking.stage];
  const shown = hovered ?? focused ?? picked ?? current;
  const step = visitSteps[shown];
  return <section className="my-booking-progress" aria-labelledby={progressId}>
    <h3 id={progressId}>Ход обслуживания</h3>
    <div className="my-booking-rail" style={{ "--booking-step": current } as CSSProperties}>
      <div className="my-booking-track" data-cancelled={booking.cancelled || undefined} aria-hidden="true">
        <img src={publicAsset("/images/kia-stinger-overhead.webp")} alt="" width="165" height="384" decoding="async" />
      </div>
      <ol onPointerLeave={() => setHovered(undefined)}>
        {visitSteps.map((item, index) => <li key={item.title}>
          <button type="button" aria-controls={`${progressId}-preview`}
            aria-current={index === current && !booking.cancelled ? "step" : undefined} aria-pressed={index === (picked ?? current)}
            onPointerMove={event => { if (event.pointerType !== "touch") setHovered(index); }}
            onFocus={() => { setHovered(undefined); setFocused(index); }} onBlur={() => setFocused(undefined)}
            onClick={() => setPicked(index)}>
            <span className="my-booking-dot" data-reached={index <= current && !booking.cancelled || undefined} aria-hidden="true" />
            {item.title}
          </button>
        </li>)}
      </ol>
    </div>
    <figure id={`${progressId}-preview`} className="my-booking-preview">
      <img src={publicAsset(`/images/${step.photo}.webp`)} alt={step.alt} width="960" height="640" decoding="async" />
      <figcaption><strong>{step.title}</strong><p>{step.description}</p></figcaption>
    </figure>
  </section>;
}

function BookingFacts({ booking }: { booking: Booking }) {
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const progressId = useId();
  const visible = !dismissed && (hovering || focused || pinned);

  function dismiss() {
    setPinned(false);
    setDismissed(true);
  }

  return <div className="my-booking-facts-region"
    onPointerLeave={() => setHovering(false)}
    onBlur={event => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      setFocused(false);
    }}
    onKeyDown={event => {
      if (event.key !== "Escape" || !visible) return;
      event.preventDefault();
      event.stopPropagation();
      trigger.current?.focus({ preventScroll: true });
      dismiss();
    }}>
    <dl className="my-booking-facts">
      <div><dt>Статус</dt><dd>
        <button ref={trigger} className="my-booking-status-toggle" type="button" aria-controls={progressId} aria-expanded={visible}
          aria-label={`Ход обслуживания. Статус: ${booking.cancelled ? "Отменена" : stages[booking.stage]}`}
          onPointerEnter={event => {
            if (event.pointerType === "touch") return;
            setHovering(true);
            setDismissed(false);
          }}
          onFocus={() => { setFocused(true); setDismissed(false); }}
          onClick={() => {
            if (pinned) dismiss();
            else { setPinned(true); setDismissed(false); }
          }}>
          <BookingStatus booking={booking} />
          <span className="my-booking-status-chevron" aria-hidden="true">⌄</span>
        </button>
      </dd></div>
      <div><dt>Визит</dt><dd>{visitLabel(booking.day, booking.time)}</dd></div>
      <div><dt>Услуги</dt><dd>{booking.serviceName}</dd></div>
    </dl>
    <div id={progressId} className="my-booking-progress-popover" hidden={!visible}>{visible && <BookingProgress booking={booking} />}</div>
  </div>;
}

function BookingModal({ booking, viewer, chatLink, fromList, onChange, onClose }: {
  booking: Booking; viewer: Viewer | null; chatLink: boolean; fromList: boolean;
  onChange: (booking: Booking) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const chat = useRef<HTMLElement>(null);
  const titleId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const hasChat = viewer?.role === "CLIENT";
  const future = Date.parse(`${booking.day}T${booking.time}:00+03:00`) > Date.now();
  const canReschedule = !booking.cancelled && future && movableStages.includes(booking.stage);
  const hasReschedule = canReschedule || booking.scheduleVersion > 0;
  const canCancel = !booking.cancelled && future && !["IN_WORK", "READY", "PAID", "CLOSED"].includes(booking.stage);

  useLayoutEffect(() => {
    const target = dialog.current;
    const trigger = document.activeElement;
    target?.showModal();
    return () => {
      if (target?.open) target.close();
      if (fromList && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [fromList]);

  useEffect(() => {
    if (chatLink) chat.current?.scrollIntoView({ block: "nearest" });
  }, [chatLink]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason || pending) return;
    setPending(true);
    setError("");
    try {
      await api(`bookings/${booking.id}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason })
      });
      onChange({ ...booking, cancelled: true });
      setNotice(`Заявка №${booking.id} отменена.`);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось отменить заявку.");
    } finally { setPending(false); }
  }

  return <dialog ref={dialog} className="my-booking-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
    }}>
    <header className="my-booking-dialog-head">
      <div><p>Заявка №{booking.id}</p><h2 id={titleId}>{booking.car}</h2></div>
      <button type="button" className="btn btn-ghost my-booking-close" onClick={close} autoFocus>Закрыть</button>
    </header>
    <div className="my-booking-columns" data-chat={hasChat}>
      <div className="my-booking-detail">
        <BookingFacts booking={booking} />
        {booking.vehicleId && <Link className="my-booking-history" to={`/istoriya/${booking.vehicleId}/`}>История автомобиля</Link>}
        <Estimates booking={booking} viewer={viewer} onStage={stage => onChange({ ...booking, stage })} />
        <Fulfillment booking={booking} viewer={viewer} onStage={stage => onChange({ ...booking, stage })} />
        {(canCancel || hasReschedule) && <div className="my-booking-actions">
          {hasReschedule && <div className="my-booking-reschedule" data-movable={canReschedule}>
            <VisitChanges booking={booking} onChange={onChange} />
          </div>}
          {canCancel && <details className="my-booking-cancel request-details">
            <summary>Отменить запись</summary>
            <form className="assignment-form cancellation-form" onSubmit={cancel}>
              <label>Причина отмены<input name="reason" required pattern={".*\\S.*"} title="Укажите причину отмены" maxLength={300} disabled={pending} /></label>
              <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "Отменяем…" : "Подтвердить отмену"}</button>
            </form>
          </details>}
        </div>}
        {error && <p className="my-booking-error" role="alert">{error}</p>}
        {notice && <p className="my-booking-notice" role="status">{notice}</p>}
      </div>
      {hasChat && <aside className="my-booking-chat" ref={chat} aria-label="Чат по заявке">
        <h3>Чат по заявке</h3><BookingChat id={booking.id} embedded />
      </aside>}
    </div>
  </dialog>;
}

export function MyBookings({ viewer }: { viewer: Viewer | null }) {
  const [bookings, setBookings] = useState<Booking[]>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const matched = /^#(booking|chat|estimate|fulfillment)-(\d+)$/.exec(hash);
  const selected = matched ? bookings?.find(booking => booking.id === Number(matched[2])) : undefined;

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const result = await api<Booking[]>("bookings", { signal: controller.signal });
        if (!controller.signal.aborted) { setBookings(result); setError(""); }
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Не удалось загрузить заявки.");
      }
    }
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 15_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [revision]);

  function update(booking: Booking) {
    setBookings(current => current?.map(item => item.id === booking.id ? booking : item));
    setRevision(value => value + 1);
  }

  function close() {
    if (state?.fromBookings) navigate(-1);
    else navigate({ pathname, search, hash: "" }, { replace: true });
  }

  return <section className="page info my-bookings" aria-labelledby="my-bookings-title">
    <header className="my-bookings-head">
      <div>
        <h1 id="my-bookings-title">Мои заявки</h1>
        {viewer?.role === "CLIENT" ? <p>Заявки вашей учётной записи. <Link to="/garazh/">Мои автомобили</Link></p>
          : <p>Заявки текущего браузера. <Link to="/vhod/">Войдите</Link>, чтобы открывать их на других устройствах.</p>}
      </div>
      <Link to="/zapis/" className="btn btn-primary">Новая запись</Link>
    </header>
    {error && <p className="my-booking-error" role="alert">{error} <button type="button" onClick={() => setRevision(value => value + 1)}>Повторить</button></p>}
    {matched && bookings && !selected && <p className="my-booking-error" role="status">Заявка недоступна.</p>}
    {!bookings && !error && <p role="status">Загружаем заявки…</p>}
    {!bookings?.length && bookings && <p className="my-bookings-empty">Здесь появится ваша первая запись.</p>}
    <div id="requests" className="my-booking-list">
      {bookings?.map(booking => <article key={booking.id}>
        <Link className="my-booking-row" to={{ pathname, search, hash: `#booking-${booking.id}` }} state={{ fromBookings: true }}>
          <span className="my-booking-row-date" aria-label={visitLabel(booking.day, booking.time)}>
            <strong>{shortDay.format(new Date(`${booking.day}T00:00:00Z`))}</strong><span>{booking.time} МСК</span>
          </span>
          <span className="my-booking-row-data"><small>Заявка №{booking.id}</small><strong>{booking.car}</strong><span>{booking.serviceName}</span></span>
          <BookingStatus booking={booking} />
          <span className="my-booking-row-arrow" aria-hidden="true">→</span>
        </Link>
      </article>)}
    </div>
    {selected && <BookingModal key={selected.id} booking={selected} viewer={viewer} chatLink={matched?.[1] === "chat"}
      fromList={Boolean(state?.fromBookings)} onChange={update} onClose={close} />}
  </section>;
}
