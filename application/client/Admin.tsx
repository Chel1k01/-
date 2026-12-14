import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { hasCrmSection, type CrmSectionId } from "../shared/crm-access";
import { stages, type CalendarData, type ReportData, type Viewer } from "../shared/services";
import { api } from "./api";
import { rubles as money } from "./money";
import { ReportCharts } from "./ReportCharts";
import "./post-calendar.css";

const today = () => new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Moscow" }).format(new Date());
const dayTitle = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const calendarDragType = "application/x-autocontour-calendar";

function shiftDay(day: string, days: number) {
  const date = new Date(`${day || today()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function AdminPage({ title, viewer, section, children }: {
  title: string; viewer: Viewer | null; section?: CrmSectionId; children: ReactNode;
}) {
  const allowed = section ? hasCrmSection(viewer, section) : viewer?.role === "ADMIN";
  return <section className="page info admin-page"><h1>{title}</h1>
    {allowed ? children : viewer ? <p>{section ? "Раздел недоступен для этой роли." : "Раздел доступен администратору."}</p>
      : <p><Link to="/vhod/">Войдите</Link> {section ? "под учётной записью сотрудника." : "как администратор."}</p>}
  </section>;
}

export function Calendar({ viewer }: { viewer: Viewer | null }) {
  const allowed = hasCrmSection(viewer, "calendar");
  const canAssign = viewer?.role === "ADMIN" && hasCrmSection(viewer, "journal");
  const [day, setDay] = useState(today);
  const [calendar, setCalendar] = useState<CalendarData>();
  const [mechanic, setMechanic] = useState("");
  const [bookingId, setBookingId] = useState("");
  const [dragging, setDragging] = useState<number>();
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!allowed || !day) return;
    const controller = new AbortController();
    api<CalendarData>(`calendar?day=${encodeURIComponent(day)}`, { signal: controller.signal }).then(setCalendar)
      .catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    return () => controller.abort();
  }, [allowed, day, revision]);

  const data = calendar?.day === day ? calendar : undefined;
  const candidates = data?.entries.filter(entry => entry.stage === "CONFIRMED" || entry.stage === "ASSIGNED") ?? [];
  const activePosts = data?.posts.filter(post => post.active && post.hours.length > 0) ?? [];
  const dragged = candidates.find(entry => entry.id === dragging);
  const mechanicId = data?.mechanics.find(option => String(option.id) === mechanic)?.id ?? data?.mechanics[0]?.id ?? 0;
  const selectedBooking = candidates.find(entry => String(entry.id) === bookingId);
  const assignablePosts = activePosts.filter(post => !post.mechanicIds.length || post.mechanicIds.includes(mechanicId));
  const occupiedByMechanic = (entry: CalendarData["entries"][number]) =>
    data?.entries.some(visit => visit.id !== entry.id && visit.time === entry.time &&
      visit.stage !== "CLOSED" && visit.mechanic?.id === mechanicId);
  const canAssignPost = (entry: CalendarData["entries"][number], post: CalendarData["posts"][number]) =>
    Boolean(mechanicId && assignablePosts.includes(post) && post.hours.includes(entry.time) && !occupiedByMechanic(entry) &&
      !data?.entries.some(visit => visit.id !== entry.id && visit.time === entry.time &&
        visit.stage !== "CLOSED" && visit.postId === post.id));
  const availablePosts = selectedBooking ? assignablePosts.filter(post => canAssignPost(selectedBooking, post)) : [];
  const cells = new Map<string, CalendarData["entries"]>();
  for (const entry of data?.entries ?? []) {
    const key = JSON.stringify([entry.postId, entry.time]);
    const visits = cells.get(key);
    if (visits) visits.push(entry);
    else cells.set(key, [entry]);
  }
  const capacity = activePosts.reduce((sum, post) => sum + post.hours.length, 0);
  const occupied = activePosts.reduce((sum, post) =>
    sum + post.hours.filter(hour => cells.has(JSON.stringify([post.id, hour]))).length, 0);

  function selectDay(value: string) {
    setDay(value);
    setBookingId("");
    setStatus("");
    setDragging(undefined);
  }

  async function assign(id: number, postId: string) {
    if (pending) return;
    if (!mechanicId) { setStatus("Выберите механика."); return; }
    setPending(true);
    setStatus("");
    try {
      await api(`bookings/${id}/stage`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "assign", mechanicId, postId })
      });
      setStatus(`Назначение по заявке №${id} сохранено.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось назначить заявку.");
    } finally {
      setRevision(count => count + 1);
      setPending(false);
      setDragging(undefined);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const post = availablePosts.find(item => item.id === form.get("postId"));
    if (selectedBooking && post) void assign(selectedBooking.id, post.id);
  }

  return <AdminPage title="Календарь загрузки" viewer={viewer} section="calendar">
    <div className="post-calendar-daybar">
      {day && <strong>{dayTitle.format(new Date(`${day}T12:00:00Z`))}</strong>}
      <nav aria-label="Дата в календаре">
        <button type="button" className="btn btn-ghost" aria-label="Предыдущий день" onClick={() => selectDay(shiftDay(day, -1))}>←</button>
        <button type="button" className="btn btn-ghost" onClick={() => selectDay(today())}>Сегодня</button>
        <button type="button" className="btn btn-ghost" aria-label="Следующий день" onClick={() => selectDay(shiftDay(day, 1))}>→</button>
      </nav>
    </div>
    <div className="assignment-form calendar-settings">
      <label>Дата визита<input type="date" value={day} onChange={event => selectDay(event.target.value)} /></label>
      {data && canAssign && <label>Механик для назначения<select value={mechanicId || ""} onChange={event => setMechanic(event.target.value)}>
        {!data.mechanics.length && <option value="">Нет механиков</option>}
        {data.mechanics.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      <button className="btn btn-ghost" onClick={() => setRevision(count => count + 1)} disabled={!day || pending}>Обновить</button>
    </div>
    <p className="feedback" role="status">{status}</p>
    {day && !data && !status && <p>Загрузка календаря…</p>}
    {data && <>
      <dl className="post-calendar-totals" aria-label="Загрузка за день">
        <div><dt>Заявки за день</dt><dd>{data.entries.length}</dd></div>
        <div><dt>Загрузка постов</dt><dd>{capacity ? Math.round(100 * occupied / capacity) + "%" : "—"}</dd></div>
        <div><dt>Без механика</dt><dd>{data.entries.filter(entry => !entry.mechanic).length}</dd></div>
        <div><dt>Ждут запчасти</dt><dd>{data.entries.filter(entry => entry.stage === "WAITING_PARTS").length}</dd></div>
      </dl>
      <p className="post-calendar-note">Время московское.{canAssign && " Для назначения перетащите подтверждённую заявку на пост в её час визита или выберите заявку и пост в форме."}</p>
      {canAssign && candidates.length > 0 && <form className="assignment-form calendar-settings" onSubmit={submit} key={day}>
        <label>Заявка<select name="booking" required value={selectedBooking ? bookingId : ""} onChange={event => setBookingId(event.target.value)}><option value="" disabled>Выберите заявку</option>
          {candidates.map(item => <option key={item.id} value={item.id}>№{item.id} · {item.time} · {item.car}</option>)}
        </select></label>
        <label>Пост<select name="postId" required defaultValue="" key={`${mechanicId}:${bookingId}`} disabled={!availablePosts.length}><option value="" disabled>
          {!selectedBooking ? "Сначала выберите заявку" : availablePosts.length ? "Выберите пост" : "Нет доступных постов"}
        </option>
          {availablePosts.map(post => <option key={post.id} value={post.id}>{post.name}</option>)}
        </select></label>
        <button className="btn btn-primary" disabled={!availablePosts.length || pending}>Сохранить назначение</button>
        {selectedBooking && occupiedByMechanic(selectedBooking) && <p className="post-calendar-note" role="status">Механик занят в это время. Выберите другого механика.</p>}
      </form>}
      {!data.hours.length && <p>В этот день сервис закрыт.</p>}
      {data.hours.length > 0 && <div className="post-calendar-grid" role="region" aria-label="Посты по часам" tabIndex={0}><table>
        <thead><tr><th scope="col">Пост</th>{data.hours.map(hour => <th scope="col" key={hour}>{hour}</th>)}</tr></thead>
        <tbody>{[...data.posts, null].map(post => <tr key={post?.id ?? "unassigned"}>
          <th scope="row">{post?.name ?? "Без поста"}
            {post?.profile && <small>{post.profile}</small>}
            {post && !post.active && <small>Отключён</small>}
            {post?.active && !post.hours.length && <small>Без смены</small>}
          </th>
          {data.hours.map(hour => {
            const entries = cells.get(JSON.stringify([post?.id ?? null, hour])) ?? [];
            const outsideShift = Boolean(post && !post.hours.includes(hour));
            const canDrop = !pending && Boolean(post && dragged?.time === hour && post.id !== dragged.postId && canAssignPost(dragged, post));
            return <td key={hour} data-drop={canDrop || undefined} data-off-shift={outsideShift || undefined} onDragOver={event => {
              if (canDrop) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }
            }} onDrop={event => {
              if (canDrop && dragged && post && event.dataTransfer.getData(calendarDragType) === String(dragged.id)) {
                event.preventDefault();
                void assign(dragged.id, post.id);
              }
            }}>
              {entries.map(entry => {
                const draggable = canAssign && !pending && Boolean(mechanicId && assignablePosts.length) && (entry.stage === "CONFIRMED" || entry.stage === "ASSIGNED");
                return <article className="post-calendar-visit" key={entry.id} data-stage={entry.stage}
                  draggable={draggable} onDragStart={event => {
                    setDragging(entry.id);
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData(calendarDragType, String(entry.id));
                  }} onDragEnd={() => setDragging(undefined)}>
                  {hasCrmSection(viewer, "journal") && (viewer?.role !== "MECHANIC" || entry.mechanic?.id === viewer.id)
                    ? <Link to={`/zhurnal/#booking-${entry.id}`} draggable={false}>№{entry.id} · {entry.car}</Link>
                    : <strong>№{entry.id} · {entry.car}</strong>}
                  <span>{entry.serviceName}</span>
                  <span>{stages[entry.stage]}{entry.mechanic && ` · ${entry.mechanic.name}`}</span>
                </article>;
              })}
            </td>;
          })}
        </tr>)}</tbody>
      </table></div>}
      <h2>Загрузка механиков</h2>
      <ul className="fulfillment-list">{data.mechanics.map(item => {
        const visits = data.entries.filter(entry => entry.mechanic?.id === item.id);
        return <li key={item.id}>{item.name} · {visits.length} ч{visits.length ? ` · ${visits.map(visit => visit.time).join(", ")}` : ""}</li>;
      })}</ul>
    </>}
  </AdminPage>;
}

function ReportTable({ title, headers, rows }: { title: string; headers: string[]; rows: ReactNode[][] }) {
  return <section className="report-section"><h2>{title}</h2>
    <div className="work-order-table" role="region" aria-label={title} tabIndex={0}><table><thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)
        : <tr><td colSpan={headers.length}>Нет данных за период.</td></tr>}</tbody>
    </table></div>
  </section>;
}

type ReportRange = Pick<ReportData, "from" | "to">;
type CalendarPeriod = "month" | "quarter";
const reportDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeZone: "UTC" });
const monthAndYear = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" });
const reportAmount = new Intl.NumberFormat("ru-RU");

function calendarPeriod(anchor: string, mode: CalendarPeriod, offset = 0): ReportRange {
  const date = new Date(`${anchor}T00:00:00Z`);
  const span = mode === "month" ? 1 : 3;
  const month = Math.floor(date.getUTCMonth() / span) * span + offset * span;
  date.setUTCMonth(month, 1);
  const from = date.toISOString().slice(0, 10);
  date.setUTCMonth(date.getUTCMonth() + span, 0);
  return { from, to: date.toISOString().slice(0, 10) };
}

function periodName(from: string, mode: CalendarPeriod) {
  const date = new Date(`${from}T00:00:00Z`);
  if (mode === "month") return monthAndYear.format(date);
  return `${Math.floor(date.getUTCMonth() / 3) + 1}-й квартал ${date.getUTCFullYear()}`;
}

function formatReportDate(day: string) {
  return reportDate.format(new Date(`${day}T00:00:00Z`));
}

export function Reports({ viewer }: { viewer: Viewer | null }) {
  const [period, setPeriod] = useState(() => {
    const to = today();
    return { from: shiftDay(to, -44), to };
  });
  const [mode, setMode] = useState<CalendarPeriod | "custom">("custom");
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [report, setReport] = useState<ReportData>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const allowed = hasCrmSection(viewer, "reports");

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    setPending(true);
    setError("");
    api<ReportData>(`reports?${new URLSearchParams(period)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setReport(result); })
      .catch(problem => { if (!controller.signal.aborted) setError(problem.message ?? "Не удалось сформировать отчёт."); })
      .finally(() => { if (!controller.signal.aborted) setPending(false); });
    return () => controller.abort();
  }, [allowed, period]);

  function applyPeriod(range: ReportRange, displayMode: CalendarPeriod | "custom") {
    setFrom(range.from);
    setTo(range.to);
    setMode(displayMode);
    setPeriod(range);
  }

  function selectCalendarMode(nextMode: CalendarPeriod) {
    if (mode === nextMode) return;
    applyPeriod(calendarPeriod(mode === "custom" ? period.to : period.from, nextMode), nextMode);
  }

  const periodQuery = report && new URLSearchParams({ from: report.from, to: report.to });

  return <AdminPage title="Отчёты" viewer={viewer} section="reports">
    <div className="report-period report-controls">
      <div className="report-period-toolbar">
        <div className="report-period-modes" role="group" aria-label="Вид периода">
          <button type="button" aria-pressed={mode === "month"} onClick={() => selectCalendarMode("month")}>По месяцам</button>
          <button type="button" aria-pressed={mode === "quarter"} onClick={() => selectCalendarMode("quarter")}>По кварталам</button>
          <button type="button" aria-pressed={mode === "custom"} onClick={() => setMode("custom")}>Свой период</button>
        </div>
        {mode !== "custom" && <nav className="report-period-step" aria-label="Переключение периода">
          <button className="btn btn-ghost" type="button" aria-label={mode === "month" ? "Предыдущий месяц" : "Предыдущий квартал"}
            disabled={period.from.startsWith("0001-01-")} onClick={() => applyPeriod(calendarPeriod(period.from, mode, -1), mode)}>‹</button>
          <strong aria-live="polite">{periodName(period.from, mode)}</strong>
          <button className="btn btn-ghost" type="button" aria-label={mode === "month" ? "Следующий месяц" : "Следующий квартал"}
            disabled={period.to.startsWith("9999-12-")} onClick={() => applyPeriod(calendarPeriod(period.from, mode, 1), mode)}>›</button>
        </nav>}
      </div>
      {mode === "custom" && <form className="assignment-form calendar-settings" onSubmit={event => {
        event.preventDefault();
        applyPeriod({ from, to }, "custom");
      }}>
        <label>Начало периода<input type="date" required min="0001-01-01" max={to || "9999-12-31"} value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>Конец периода<input type="date" required min={from || "0001-01-01"} max="9999-12-31" value={to} onChange={event => setTo(event.target.value)} /></label>
        <button className="btn btn-primary" disabled={pending}>Сформировать отчёт</button>
      </form>}
      <div className="report-range-actions">
        <button type="button" className="btn btn-ghost" onClick={() => applyPeriod(calendarPeriod(today(), "month", -1), "month")}>Прошлый месяц</button>
        <button type="button" className="btn btn-ghost" onClick={() => applyPeriod(calendarPeriod(today(), "quarter", -1), "quarter")}>Прошлый квартал</button>
        <button type="button" className="btn btn-ghost" onClick={() => {
          const end = today();
          applyPeriod({ from: shiftDay(end, -44), to: end }, "custom");
        }}>Последние 45 дней</button>
      </div>
    </div>
    <p className="feedback report-controls" role="status">{error || (pending ? "Формируем отчёт…" : "")}</p>
    {report && <div className="report-print" aria-busy={pending}>
      <header className="report-result-heading">
        <h2>Отчёт за {formatReportDate(report.from)} — {formatReportDate(report.to)}</h2>
        <div className="estimate-actions report-controls">
          <a className="btn btn-primary" href={`/api/reports/xlsx?${periodQuery}`}>Скачать XLSX</a>
          <a className="btn btn-ghost" href={`/api/reports/pdf?${periodQuery}`}>Скачать PDF</a>
          <button className="btn btn-ghost" type="button" onClick={() => window.print()}>Печать</button>
        </div>
      </header>
      <dl className="report-metrics">
        <div><dt>Заявки</dt><dd>{reportAmount.format(report.visits)}</dd></div>
        <div><dt>Выручка</dt><dd>{money.format(report.revenue)}</dd></div>
        <div><dt>Оплаты</dt><dd>{reportAmount.format(report.payments)}</dd></div>
        <div><dt>Отмены</dt><dd>{reportAmount.format(report.cancellations.length)}</dd></div>
        <div><dt>Отзывы за период</dt><dd>{reportAmount.format(report.reviews.count)}</dd></div>
        <div><dt>Средняя оценка</dt><dd>{report.reviews.rating == null ? "—" : report.reviews.rating.toFixed(1).replace(".", ",")}</dd></div>
      </dl>
      <p className="muted">Заявки и загрузка учитываются по дате визита. Выручка и отмены — по дате оплаты или отмены, по Москве.</p>
      <ReportCharts report={report} />
      <div className="report-grid">
        <ReportTable title="Заявки по услугам" headers={["Услуга", "Заявки"]} rows={report.byService.map(row => [row.label, row.count])} />
        <ReportTable title="Заявки по статусам" headers={["Статус", "Заявки"]} rows={report.byStage.map(row => [row.label, row.count])} />
        <ReportTable title="Загрузка постов" headers={["Пост", "Назначено, ч", "Доступно, ч"]} rows={report.byPost.map(row => [row.label, row.hours, row.capacity])} />
        <ReportTable title="Загрузка механиков" headers={["Механик", "Назначено, ч"]} rows={report.byMechanic.map(row => [row.label, row.hours])} />
      </div>
      <ReportTable title="Отмены" headers={["Заявка", "Дата", "Услуга", "Причина"]} rows={report.cancellations.map(row => [row.id, row.day, row.service, row.reason ?? "Не указана"])} />
    </div>}
  </AdminPage>;
}
