import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { customerDecisionReasonLimit, customerDecisionSources } from "../shared/admin";
import type { Booking, EstimateDetails, EstimateItem, PriceEntry, PriceKind, Viewer } from "../shared/services";
import { api, ApiError } from "./api";
import { rubles as money } from "./money";
import { readPhoto } from "./photos";
import { useJournalPanel } from "./JournalWorkspace";

const decidedTime = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });
const eligible = ["DIAGNOSIS", "ESTIMATE_REJECTED", "IN_WORK"];

function Editor({ booking, details, onStage }: {
  booking: Booking; details: EstimateDetails; onStage: (stage: Booking["stage"]) => void;
}) {
  const [rows, setRows] = useState<{ key: number; kind: PriceKind; priceItemId: string }[]>([
    { key: 0, kind: "WORK", priceItemId: booking.service }
  ]);
  const next = useRef(1);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [catalog, setCatalog] = useState<PriceEntry[]>();
  const [catalogError, setCatalogError] = useState("");
  const [revision, setRevision] = useState(0);
  const photoCapacity = 3 - details.photos.length;
  const canSubmit = rows.every(row => catalog?.some(item => item.id === row.priceItemId && item.kind === row.kind));

  useEffect(() => {
    const controller = new AbortController();
    api<PriceEntry[]>("journal/price-list", { signal: controller.signal }).then(setCatalog)
      .catch(error => { if (!controller.signal.aborted) setCatalogError(error.message); });
    return () => controller.abort();
  }, [revision]);

  function reloadCatalog() {
    setCatalog(undefined);
    setCatalogError("");
    setRevision(value => value + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canSubmit) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const files = form.getAll("photos").filter((file): file is File => file instanceof File && file.size > 0);
      if (files.length > photoCapacity) throw new Error(`Можно добавить ещё фото: ${photoCapacity}.`);
      const photos = await Promise.all(files.map(readPhoto));
      const items = rows.map(row => {
        const item = catalog?.find(entry => entry.id === row.priceItemId);
        if (!item) throw new Error("Выберите позицию из прайс-листа.");
        return { priceItemId: item.id, name: item.name, price: item.price, quantity: Number(form.get(`quantity-${row.key}`)) };
      });
      await api(`bookings/${booking.id}/estimates`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ diagnosis: form.get("diagnosis"), items, photos })
      });
      onStage("APPROVAL");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось отправить смету.");
      if (error instanceof ApiError && error.status === 409) reloadCatalog();
    } finally {
      setPending(false);
    }
  }

  return <form className="estimate-editor" onSubmit={submit}>
    <h4>{booking.stage === "IN_WORK" ? "Дополнительная смета" : "Смета на согласование"}</h4>
    <label>Результаты диагностики<textarea name="diagnosis" defaultValue={details.diagnosis ?? ""} required maxLength={3000} rows={3} /></label>
    {photoCapacity > 0 && <label>Фото JPEG или PNG, до 1 МБ каждое<input type="file" name="photos" accept="image/jpeg,image/png" multiple={photoCapacity > 1} /></label>}
    {catalogError && <div className="estimate-actions"><p className="feedback" role="alert">{catalogError}</p>
      <button type="button" className="btn btn-ghost" onClick={reloadCatalog}>Повторить загрузку прайс-листа</button>
    </div>}
    {!catalog && !catalogError && <p role="status">Загрузка прайс-листа…</p>}
    {rows.map((row, index) => {
      const options = catalog?.filter(item => item.kind === row.kind) ?? [];
      const selected = options.find(item => item.id === row.priceItemId);
      return <fieldset className="estimate-fields" key={row.key} disabled={pending || !catalog}>
        <legend>Позиция {index + 1}</legend>
        <label>Тип<select value={row.kind} onChange={event => {
          const kind = event.target.value === "PART" ? "PART" : "WORK";
          setRows(current => current.map(item => item.key === row.key ? { ...item, kind, priceItemId: "" } : item));
        }}><option value="WORK">Работа</option><option value="PART">Запчасть</option></select></label>
        <label>{row.kind === "WORK" ? "Работа" : "Запчасть"}<select value={selected?.id ?? ""} required onChange={event => {
          const priceItemId = event.target.value;
          setRows(current => current.map(item => item.key === row.key ? { ...item, priceItemId } : item));
        }}>
          <option value="" disabled>{options.length ? "Выберите из прайс-листа" : "Нет доступных позиций"}</option>
          {options.map(item => <option key={item.id} value={item.id}>{item.name} · {money.format(item.price)}</option>)}
        </select></label>
        <label>Количество<input name={`quantity-${row.key}`} type="number" min={1} max={99} defaultValue={1} required /></label>
        {rows.length > 1 && <button type="button" className="btn btn-ghost" onClick={() => setRows(current => current.filter(item => item.key !== row.key))}>Удалить</button>}
      </fieldset>;
    })}
    <div className="estimate-actions">
      <button type="button" className="btn btn-ghost" disabled={pending || rows.length >= 20} onClick={() => {
        const key = next.current++;
        setRows(current => [...current, { key, kind: "WORK", priceItemId: "" }]);
      }}>Добавить позицию</button>
      <button className="btn btn-primary" disabled={pending || !canSubmit}>Отправить на согласование</button>
    </div>
    <p className="feedback" role="status">{error}</p>
  </form>;
}

function EstimateCard({ estimate, booking, viewer, onStage }: {
  estimate: EstimateDetails["estimates"][number]; booking: Booking; viewer: Viewer | null;
  onStage: (stage: Booking["stage"]) => void;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [recording, setRecording] = useState(false);
  const active = !estimate.resolvedAt && booking.stage === "APPROVAL" && !booking.cancelled;
  const canRecord = active && viewer?.role === "ADMIN";
  const recordingCustomerDecision = canRecord && recording;
  const canDecide = active && (viewer?.role === "CLIENT" || recordingCustomerDecision);
  const total = (items: EstimateItem[]) => items.reduce((sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity, 0) / 100;

  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canDecide || pending) return;
    const form = new FormData(event.currentTarget);
    const decisions = estimate.items.map(item => ({ id: item.id, approved: form.get(String(item.id)) === "approve" }));
    const reason = String(form.get("reason") ?? "").trim();
    if (recordingCustomerDecision && !reason) {
      setError("Кратко опишите, как получено решение клиента.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const path = recordingCustomerDecision ? "record-customer-decision" : "decision";
      const request = recordingCustomerDecision
        ? { decisions, source: form.get("source"), reason, confirmed: form.has("confirmed") }
        : { decisions };
      const result = await api<{ stage: Booking["stage"] }>(`bookings/${booking.id}/estimates/${estimate.id}/${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request)
      });
      setRecording(false);
      onStage(result.stage);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось сохранить решения.");
    } finally {
      setPending(false);
    }
  }

  return <form className="estimate-card" onSubmit={decide}>
    <h4>{estimate.additional ? "Дополнительная смета" : "Смета"} №{estimate.id}</h4>
    {canRecord && !recording && <button className="btn btn-ghost" type="button" onClick={() => {
      setError("");
      setRecording(true);
    }}>Зафиксировать решение клиента</button>}
    {recordingCustomerDecision && <p>Укажите решения клиента по всем позициям сметы, затем подтвердите, как их получили.</p>}
    {estimate.items.map(item => <div className="estimate-line" key={item.id}>
      <div><strong>{item.title}</strong><p>{item.kind === "WORK" ? "Работа" : "Запчасть"} · {item.quantity} × {money.format(item.unitPrice)}</p></div>
      <strong>{money.format(item.unitPrice * item.quantity)}</strong>
      {canDecide && <label>Решение<select name={String(item.id)} defaultValue="" disabled={pending} required>
        <option value="" disabled>Выберите решение</option><option value="approve">Согласовать</option><option value="reject">Отклонить</option>
      </select></label>}
      {item.decidedAt && <p>{item.approved ? "Согласовано" : "Отклонено"} · {item.decidedBy?.name} · {decidedTime.format(new Date(item.decidedAt))} МСК</p>}
    </div>)}
    <p><strong>По смете {money.format(total(estimate.items))}</strong></p>
    {estimate.resolvedAt && <p>Согласовано на {money.format(total(estimate.items.filter(item => item.approved)))}</p>}
    {active && !viewer && <p><Link to="/vhod/">Войдите</Link>, чтобы согласовать смету.</p>}
    {recordingCustomerDecision && <fieldset className="estimate-editor" disabled={pending}>
      <legend>Подтверждение решения клиента</legend>
      <label>Как получено решение<select name="source" required defaultValue="">
        <option value="" disabled>Выберите канал</option>
        {Object.entries(customerDecisionSources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Пояснение<textarea name="reason" maxLength={customerDecisionReasonLimit} required rows={2} /></label>
      <label className="part-choice"><input type="checkbox" name="confirmed" required />Подтверждаю, что клиент сообщил эти решения</label>
      <div className="estimate-actions">
        <button className="btn btn-primary" type="submit">Сохранить решение клиента</button>
        <button className="btn btn-ghost" type="button" onClick={() => { setRecording(false); setError(""); }}>Отмена</button>
      </div>
    </fieldset>}
    {canDecide && !recordingCustomerDecision && <button className="btn btn-primary" disabled={pending}>Сохранить решения</button>}
    <p className="feedback" role="status">{error}</p>
  </form>;
}

export function Estimates({ booking, viewer, onStage }: {
  booking: Booking; viewer: Viewer | null; onStage: (stage: Booking["stage"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const panel = useJournalPanel("estimate", booking.id);
  const [details, setDetails] = useState<EstimateDetails>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api<EstimateDetails>(`bookings/${booking.id}/details`, { signal: controller.signal })
      .then(result => { setDetails(result); setError(""); })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [booking.id, booking.stage, open, revision]);

  function update(stage: Booking["stage"]) {
    onStage(stage);
    setRevision(value => value + 1);
  }

  return <details className="request-details" ref={panel} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Диагностика и сметы</summary>
    {error && <p className="feedback" role="status">{error}</p>}
    {!details && !error && open && <p>Загрузка…</p>}
    {details?.diagnosis && <p className="diagnosis-text">{details.diagnosis}</p>}
    {details && !details.diagnosis && <p>Результаты диагностики ещё не внесены.</p>}
    {details && details.photos.length > 0 && <div className="diagnostic-photos">{details.photos.map((photo, index) => {
      const url = `/api/bookings/${booking.id}/photos/${photo.id}`;
      return <a key={photo.id} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Фото диагностики ${index + 1}`} loading="lazy" /></a>;
    })}</div>}
    {details?.estimates.map(estimate => <EstimateCard key={estimate.id} estimate={estimate} booking={booking} viewer={viewer} onStage={update} />)}
    {details && !booking.cancelled && viewer && viewer.role !== "CLIENT" && eligible.includes(booking.stage) &&
      (viewer.role !== "MECHANIC" || booking.stage !== "IN_WORK") &&
      <Editor booking={booking} details={details} onStage={update} />}
  </details>;
}
