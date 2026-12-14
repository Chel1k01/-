import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { auditLabels, customerDecisionSources, importMaxBytes, importMaxRows, importMime, type AuditPage, type ImportReport } from "../shared/admin";
import { hasCrmSection } from "../shared/crm-access";
import { paymentMethodLabels, roleLabels, type Viewer } from "../shared/services";
import { AdminPage } from "./Admin";
import { api } from "./api";

const moscowTime = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Moscow" });

export function AuditLog({ viewer }: { viewer: Viewer | null }) {
  const [filter, setFilter] = useState<{ query: string; before: number | null }>({ query: "", before: null });
  const [page, setPage] = useState<AuditPage>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const allowed = hasCrmSection(viewer, "audit");
  const canOpenBooking = hasCrmSection(viewer, "journal");
  const isAdmin = viewer?.role === "ADMIN";
  const isMechanic = viewer?.role === "MECHANIC";
  const actions = Object.entries(auditLabels).filter(([action]) => isAdmin || (
    !["LOGIN_REJECTED", "REGISTER", "CUSTOMER_IMPORT", "PAYMENT_RECORDED"].includes(action) && (isMechanic || action !== "ROLE_SWITCH")
  ));
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const query = new URLSearchParams(filter.query);
    if (filter.before !== null) query.set("before", String(filter.before));
    setPending(true);
    setError("");
    api<AuditPage>(`audit?${query}`, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setPage(previous => ({
          entries: filter.before === null ? result.entries : [...(previous?.entries ?? []), ...result.entries],
          nextBefore: result.nextBefore
        }));
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setPending(false); });
    return () => controller.abort();
  }, [allowed, filter]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value !== "") query.set(key, value);
    }
    setPage(undefined);
    setFilter({ query: query.toString(), before: null });
  }

  return <AdminPage title="Журнал действий" viewer={viewer} section="audit">
    {isMechanic && <p className="muted">События по вашим назначениям и входам в систему.</p>}
    {viewer?.role === "RECEPTIONIST" && <p className="muted">Рабочие события по заявкам и ваши входы в систему.</p>}
    <form className="assignment-form calendar-settings" onSubmit={search}>
      <label>Дата с<input name="from" type="date" /></label>
      <label>Дата по<input name="to" type="date" /></label>
      <label>Событие<select name="action"><option value="">Все события</option>
        {actions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Номер заявки<input name="booking" type="number" min={1} max={2_147_483_647} step={1} /></label>
      <button className="btn btn-primary" disabled={pending}>Найти</button>
    </form>
    {pending && <p role="status">Загрузка событий…</p>}
    {error && <p className="feedback" role="alert">{error}</p>}
    {page && (page.entries.length === 0 ? <p>Событий по этим условиям нет.</p> :
      <div className="work-order-table audit-table"><table>
        <thead><tr><th scope="col">Дата и время, МСК</th><th scope="col">Пользователь</th><th scope="col">Действие</th><th scope="col">Подробности</th></tr></thead>
        <tbody>{page.entries.map(event => <tr key={event.id}>
          <td>{moscowTime.format(new Date(event.createdAt))}</td>
          <td>{event.actorName ?? (event.bookingId && !event.actorRole ? "Гость" : null)}
            {event.actorRole && <div>{roleLabels[event.actorRole]}</div>}
            {!event.actorName && !event.actorRole && !event.bookingId && "—"}
          </td>
          <td>{auditLabels[event.action]}</td>
          <td>
            {event.bookingId && (canOpenBooking ? <Link to={`/zhurnal/#booking-${event.bookingId}`}>Заявка №{event.bookingId}</Link>
              : <span>Заявка №{event.bookingId}</span>)}
            {event.referenceId && <div>{event.action.startsWith("PART_ORDER_") ? "Заказ запчастей" : "Смета"} №{event.referenceId}</div>}
            {event.details && ("kind" in event.details
              ? event.details.kind === "PAYMENT_METHOD"
                ? <p>Способ оплаты: {paymentMethodLabels[event.details.previous]} → {paymentMethodLabels[event.details.current]}. Причина: {event.details.reason}</p>
                : <p>Решение клиента зафиксировано администратором · {customerDecisionSources[event.details.source]}. {event.details.reason}</p>
              : <span>Добавлено строк {event.details.imported}, пропущено {event.details.skipped}, ошибок {event.details.errors}</span>)}
            {!event.bookingId && !event.referenceId && !event.details && "—"}
          </td>
        </tr>)}</tbody>
      </table></div>)}
    {page?.nextBefore && <button type="button" className="btn btn-ghost" disabled={pending}
      onClick={() => setFilter({ query: filter.query, before: page.nextBefore })}>Показать ещё</button>}
  </AdminPage>;
}

export function CustomerImport({ viewer }: { viewer: Viewer | null }) {
  const [report, setReport] = useState<ImportReport>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("workbook");
    setError("");
    setReport(undefined);
    if (!(file instanceof File) || !/\.xlsx$/i.test(file.name) || !file.size || file.size > importMaxBytes) {
      setError("Выберите файл XLSX размером до 1 МБ.");
      return;
    }
    setPending(true);
    try {
      setReport(await api<ImportReport>("customer-import", { method: "POST", headers: { "Content-Type": importMime }, body: file }));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось импортировать файл.");
    } finally {
      setPending(false);
    }
  }

  return <AdminPage title="Импорт клиентов и автомобилей" viewer={viewer} section="import">
    <div className="card-actions">
      <a className="btn btn-ghost" href="/api/customer-import/template">Скачать шаблон XLSX</a>
      {hasCrmSection(viewer, "customers") && <Link className="btn btn-ghost" to="/klienty/">Клиенты и автомобили</Link>}
    </div>
    <p>Заполните одну строку на автомобиль. Для клиента без автомобиля оставьте столбцы автомобиля пустыми. Сохраняйте заголовки шаблона. Максимум {importMaxRows} строк и 1 МБ на файл.</p>
    <form className="card-form price-form" onSubmit={submit}>
      <fieldset disabled={pending}>
        <label>Файл XLSX<input name="workbook" type="file" accept={`.xlsx,${importMime}`} required /></label>
        <button className="btn btn-primary">{pending ? "Импортируем…" : "Импортировать"}</button>
      </fieldset>
    </form>
    {error && <p className="feedback" role="alert">{error}</p>}
    {report && <section className="price-section">
      <h2>Результат импорта</h2>
      <dl className="prices">
        <div><dt>Добавлено строк</dt><dd>{report.imported}</dd></div>
        <div><dt>Новых клиентов</dt><dd>{report.customers}</dd></div>
        <div><dt>Новых автомобилей</dt><dd>{report.vehicles}</dd></div>
        <div><dt>Пропущено совпадающих строк</dt><dd>{report.skipped}</dd></div>
        <div><dt>Строк с ошибками</dt><dd>{report.errors}</dd></div>
      </dl>
      {report.issues.length > 0 && <div className="work-order-table"><table>
        <thead><tr><th scope="col">Строка в XLSX</th><th scope="col">Причина</th></tr></thead>
        <tbody>{report.issues.map(issue => <tr key={issue.row}><td>{issue.row}</td><td>{issue.message}</td></tr>)}</tbody>
      </table></div>}
    </section>}
  </AdminPage>;
}
