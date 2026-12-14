import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { hasCrmSection } from "../shared/crm-access";
import { questionLimits, questionStatuses, type CustomerQuestion, type CustomerQuestionPage, type QuestionStatus } from "../shared/questions";
import type { Viewer } from "../shared/services";
import { api } from "./api";
import "./crm-questions.css";

const statuses = Object.keys(questionStatuses) as QuestionStatus[];
const questionDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Moscow" });

function QuestionCard({ item, onSave }: { item: CustomerQuestion; onSave: (updated: CustomerQuestion) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const updated = await api<CustomerQuestion>(`customer-questions/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: fields.get("status"), note: fields.get("note"), version: item.version })
      });
      onSave(updated);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить изменения.");
    } finally {
      setPending(false);
    }
  }

  return <article className="crm-question">
    <header className="crm-question-head">
      <div><h2>№{item.id} · {item.name}</h2><time dateTime={item.createdAt}>{questionDate.format(new Date(item.createdAt))} МСК</time></div>
      <span className="crm-question-status" data-status={item.status}>{questionStatuses[item.status]}</span>
    </header>
    <p className="crm-question-copy">{item.question}</p>
    <a className="crm-question-phone" href={`tel:${item.phone}`}>{item.phone}</a>
    <details name="crm-customer-question">
      <summary>Обработка вопроса</summary>
      <form onSubmit={save} key={item.version} className="crm-question-form">
        <label>Статус<select name="status" defaultValue={item.status} disabled={pending}>
          {statuses.map(status => <option key={status} value={status}>{questionStatuses[status]}</option>)}
        </select></label>
        <label>Итог разговора<textarea name="note" defaultValue={item.note} rows={3} maxLength={questionLimits.note} disabled={pending} /></label>
        <button className="crm-button" type="submit" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить"}</button>
      </form>
      {error && <p className="crm-questions-error" role="alert">{error}</p>}
    </details>
  </article>;
}

export function CrmQuestions({ viewer }: { viewer: Viewer | null }) {
  const [filter, setFilter] = useState<QuestionStatus | "">("");
  const [before, setBefore] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState<CustomerQuestionPage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const allowed = hasCrmSection(viewer, "questions");

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (filter) query.set("status", filter);
    if (before !== null) query.set("before", String(before));
    setLoading(true);
    setError("");
    api<CustomerQuestionPage>(`customer-questions?${query}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setPage(current => before === null ? result : { ...result, entries: [...(current?.entries ?? []), ...result.entries] });
    }).catch(problem => {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Не удалось загрузить вопросы.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [allowed, before, filter, reload]);

  function refresh(next: QuestionStatus | "") {
    setPage(undefined);
    setNotice("");
    setBefore(null);
    setFilter(next);
    setReload(value => value + 1);
  }

  function update(item: CustomerQuestion) {
    setPage(current => current && {
      ...current,
      entries: current.entries.flatMap(entry => entry.id === item.id ? (!filter || item.status === filter ? [item] : []) : [entry])
    });
    setNotice(`Изменения в вопросе №${item.id} сохранены.`);
  }

  return <section className="page info crm-questions" aria-labelledby="crm-questions-title">
    <h1 id="crm-questions-title">Вопросы клиентов</h1>
    {!allowed ? (viewer ? <p>Раздел недоступен для этой роли.</p> : <p><Link to="/vhod/">Войдите</Link> под учётной записью сотрудника.</p>) : <>
      <div className="crm-questions-toolbar">
        <label>Статус<select value={filter} onChange={event => refresh(event.currentTarget.value as QuestionStatus | "")}>
          <option value="">Все вопросы</option>
          {statuses.map(status => <option key={status} value={status}>{questionStatuses[status]}</option>)}
        </select></label>
        <button className="crm-button crm-button--plain" type="button" onClick={() => refresh(filter)} disabled={loading}>Обновить список</button>
      </div>
      {loading && <p role="status">Загружаем вопросы…</p>}
      {error && <p className="crm-questions-error" role="alert">{error}</p>}
      {notice && <p className="crm-questions-notice" role="status">{notice}</p>}
      {page && (page.entries.length ? <div className="crm-questions-list">
        {page.entries.map(item => <QuestionCard key={item.id} item={item} onSave={update} />)}
      </div> : <p>Вопросов с этим статусом пока нет.</p>)}
      {page?.nextBefore != null && <button className="crm-button crm-button--plain" type="button" disabled={loading}
        onClick={() => setBefore(page.nextBefore)}>Показать ещё</button>}
    </>}
  </section>;
}
