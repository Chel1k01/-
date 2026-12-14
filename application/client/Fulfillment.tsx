import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { paymentCorrectionReasonLimit, paymentMethodLabels, type Booking, type FulfillmentDetails, type PaymentDetails, type Supplier, type Viewer } from "../shared/services";
import { api, ApiError } from "./api";
import { rubles } from "./money";
import { useJournalPanel } from "./JournalWorkspace";

const fulfillmentStages: Booking["stage"][] = ["WAITING_PARTS", "WAITING_REPAIR", "IN_WORK", "READY", "PAID", "CLOSED"];
const orderStages = { CREATED: "Создан", SENT: "Отправлен", RECEIVED: "Получен" };
const paymentDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });

function PaymentSummary({ payment }: { payment: PaymentDetails }) {
  return <p>Оплачено {rubles.format(payment.amount)} · {paymentMethodLabels[payment.method]} · {paymentDate.format(new Date(payment.paidAt))} МСК</p>;
}

export function Fulfillment({ booking, viewer, onStage }: {
  booking: Booking; viewer: Viewer | null; onStage: (stage: Booking["stage"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState<FulfillmentDetails>();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const staff = viewer?.role === "RECEPTIONIST" || viewer?.role === "ADMIN";
  const waiting = booking.stage === "WAITING_PARTS";
  const visible = fulfillmentStages.includes(booking.stage);
  const panel = useJournalPanel("fulfillment", booking.id, visible);
  const active = !booking.cancelled;
  const path = `bookings/${booking.id}`;
  useEffect(() => {
    if (!visible || !open) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    api<FulfillmentDetails>(`${path}/fulfillment`, options).then(setDetails)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    if (staff && waiting && active) {
      api<Supplier[]>("suppliers", options).then(result => setSuppliers(result.filter(supplier => supplier.active)))
        .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    }
    return () => controller.abort();
  }, [active, booking.stage, open, path, staff, revision, visible, waiting]);

  async function update(endpoint: string, method: string, body: Record<string, unknown>) {
    setPending(true);
    setError("");
    try {
      const result = await api<{ stage?: Booking["stage"] }>(`${path}/${endpoint}`, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      if (result.stage) onStage(result.stage);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось обновить заявку.");
    } finally {
      setRevision(value => value + 1);
      setPending(false);
    }
  }

  if (!visible) return null;
  return <details className="request-details" ref={panel} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{staff ? "Заказ-наряд, запчасти и оплата" : "Заказ-наряд"}</summary>
    {open && !details && !error && <p>Загрузка…</p>}
    <p className="feedback" role="status">{error}</p>
    {details && <>
      {details.items.length > 0 && <p className="fulfillment-total">Согласовано на <strong>{rubles.format(details.total)}</strong>. <Link to={`/zakaz-naryad/${booking.id}/`} target="_blank" rel="noopener">Открыть заказ-наряд</Link></p>}
      {waiting && staff && details.outstanding.length > 0 && <div className="estimate-card">
        <h4>Запчасти к заказу</h4>
        {active ? <form key={details.outstanding.map(item => item.id).join("-")} className="estimate-editor" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const itemIds = form.getAll("parts").map(Number);
          if (!itemIds.length) { setError("Выберите хотя бы одну позицию."); return; }
          void update("part-orders", "POST", { supplierId: Number(form.get("supplier")), itemIds });
        }}>
          {details.outstanding.map(item => <label className="part-choice" key={item.id}><input name="parts" type="checkbox" value={item.id} defaultChecked />{item.title} · {item.quantity} шт.</label>)}
          <label>Поставщик<select name="supplier" defaultValue="" required><option value="" disabled>Выберите поставщика</option>
            {suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select></label>
          {suppliers.length === 0 && <p>Нет доступных поставщиков. Администратор может добавить или включить поставщика в справочнике.</p>}
          <button className="btn btn-primary" disabled={pending || !suppliers.length}>Создать заказ поставщику</button>
        </form> : <ul className="fulfillment-list">{details.outstanding.map(item => <li key={item.id}>{item.title} · {item.quantity} шт.</li>)}</ul>}
      </div>}
      {details.orders.map(order => <div className="estimate-card" key={order.id}>
        <h4>Заказ поставщику №{order.id} · {orderStages[order.stage]}</h4>
        <p>{order.supplier.name}{order.supplier.contact && ` · ${order.supplier.contact}`}</p>
        <ul className="fulfillment-list">{order.items.map(item => <li key={item.id}>{item.title} · {item.quantity} шт.</li>)}</ul>
        {staff && waiting && active && order.stage !== "RECEIVED" && <button className="btn btn-ghost" disabled={pending} onClick={() => {
          void update(`part-orders/${order.id}`, "PATCH", { action: order.stage === "CREATED" ? "send" : "receive" });
        }}>{order.stage === "CREATED" ? "Отметить отправку" : "Принять запчасти"}</button>}
      </div>)}
      {staff && active && booking.stage === "READY" && <form className="assignment-form" onSubmit={event => {
        event.preventDefault();
        void update("payment", "POST", { method: new FormData(event.currentTarget).get("method") });
      }}>
        <label>Оплата на месте<select name="method" required defaultValue=""><option value="" disabled>Выберите способ</option>
          {Object.entries(paymentMethodLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button className="btn btn-primary" disabled={pending}>Зафиксировать {rubles.format(details.total)}</button>
      </form>}
      {details.payment && <PaymentSummary payment={details.payment} />}
    </>}
  </details>;
}

type CorrectedPayment = { payment: PaymentDetails; paymentRevision: number };

function PaymentCorrection({ id, payment, revision, onSaved, onRefresh }: {
  id: string; payment: PaymentDetails; revision: number; onSaved: (result: CorrectedPayment) => void; onRefresh: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || stale) return;
    const fields = new FormData(event.currentTarget);
    const reason = String(fields.get("reason") ?? "").trim();
    if (!reason) { setError("Укажите причину корректировки."); return; }
    setPending(true);
    setError("");
    try {
      const result = await api<CorrectedPayment>(`bookings/${id}/payment`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: fields.get("method"), previousMethod: payment.method, revision, reason })
      });
      onSaved(result);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 409) setStale(true);
      setError(problem instanceof Error ? problem.message : "Не удалось исправить способ оплаты.");
    } finally {
      setPending(false);
    }
  }

  return <details className="request-details print-action">
    <summary>Исправить способ оплаты</summary>
    <form className="assignment-form" onSubmit={submit}>
      <label>Новый способ оплаты<select name="method" defaultValue="" required disabled={pending || stale}>
        <option value="" disabled>Выберите способ</option>
        {Object.entries(paymentMethodLabels).filter(([value]) => value !== payment.method)
          .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Причина корректировки<textarea name="reason" rows={2} maxLength={paymentCorrectionReasonLimit} required disabled={pending || stale} /></label>
      <button className="btn btn-primary" type="submit" disabled={pending || stale}>{pending ? "Сохраняем…" : "Сохранить корректировку"}</button>
    </form>
    {error && <p className="feedback" role="alert">{error}</p>}
    {stale && <button className="btn btn-ghost" type="button" onClick={onRefresh}>Обновить заказ-наряд</button>}
  </details>;
}

export function WorkOrder() {
  const { id } = useParams();
  const [order, setOrder] = useState<{ id: string; details: FulfillmentDetails }>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [savedId, setSavedId] = useState<string>();
  const details = order?.id === id ? order?.details : undefined;

  useEffect(() => {
    if (!id || !/^\d+$/.test(id)) { setError("Заказ-наряд не найден."); return; }
    const controller = new AbortController();
    setError("");
    api<FulfillmentDetails>(`bookings/${id}/fulfillment`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setOrder({ id, details: result }); })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [id, refresh]);

  function reload() {
    setOrder(undefined);
    setSavedId(undefined);
    setRefresh(value => value + 1);
  }

  return <section className="page info work-order">
    <h1>Заказ-наряд №{id}</h1>
    {error && <p className="feedback" role="status">{error}</p>}
    {!details && !error && <p>Загрузка…</p>}
    {details && !details.items.length && <p>Согласованных позиций пока нет.</p>}
    {details && details.items.length > 0 && <>
      <p>«АвтоКонтур» · {details.car} · {details.day.split("-").reverse().join(".")} в {details.time} МСК</p>
      <div className="work-order-table"><table>
        <thead><tr><th scope="col">Позиция</th><th scope="col">Тип</th><th scope="col">Количество</th><th scope="col">Цена</th><th scope="col">Сумма</th></tr></thead>
        <tbody>{details.items.map(item => <tr key={item.id}>
          <td>{item.title}</td><td>{item.kind === "WORK" ? "Работа" : "Запчасть"}</td><td>{item.quantity}</td>
          <td>{rubles.format(item.unitPrice)}</td><td>{rubles.format(item.unitPrice * item.quantity)}</td>
        </tr>)}</tbody>
        <tfoot><tr><th colSpan={4} scope="row">Итого</th><td>{rubles.format(details.total)}</td></tr></tfoot>
      </table></div>
    </>}
    {details?.payment && <PaymentSummary payment={details.payment} />}
    {savedId && savedId === id && <p className="feedback print-action" role="status">Способ оплаты исправлен. Причина добавлена в журнал действий.</p>}
    {id && details?.payment && details.paymentRevision !== undefined && <PaymentCorrection id={id} payment={details.payment}
      key={`${id}:${details.paymentRevision}`} revision={details.paymentRevision} onRefresh={reload} onSaved={result => {
        setSavedId(id);
        setOrder(current => current?.id === id ? { id, details: { ...current.details, ...result } } : current);
      }} />}
    {details && details.items.length > 0 && <button className="btn btn-primary print-action" onClick={() => window.print()}>Печать / сохранить PDF</button>}
  </section>;
}
