import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { stages, type Booking } from "../shared/services";

export const journalStages = { ...stages, CANCELLED: "Отменена" };
export type JournalStage = keyof typeof journalStages;

export type JournalFilters = { q?: string; from?: string; to?: string; stage?: string };

export type JournalRow = Booking & {
  post: string | null;
  postId?: string | null;
  customer?: string;
  mechanic?: { id?: number; name: string } | null;
  chatAvailable?: boolean;
  cancellable?: boolean;
};

export function journalDate(day: string) {
  const [year, month, date] = day.split("-");
  return `${date}.${month}.${year}`;
}

export function journalStage(entry: Booking): JournalStage {
  return entry.cancelled ? "CANCELLED" : entry.stage;
}

export function useJournalPanel(panel: "estimate" | "fulfillment", id: number, visible = true) {
  const { hash } = useLocation();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!visible || hash !== `#${panel}-${id}` || !ref.current) return;
    ref.current.open = true;
    ref.current.querySelector("summary")?.focus({ preventScroll: true });
    ref.current.scrollIntoView({ block: "nearest" });
  }, [hash, id, panel, visible]);
  return ref;
}

export function JournalFilterForm({ filters, mechanic, onChange }: {
  filters: JournalFilters;
  mechanic: boolean;
  onChange: (filters: JournalFilters) => void;
}) {
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const from = String(fields.get("from") ?? "");
    const to = String(fields.get("to") ?? "");
    if (from && to && from > to) {
      const end = form.elements.namedItem("to");
      if (end instanceof HTMLInputElement) {
        end.setCustomValidity("Конец периода должен быть не раньше начала.");
        end.reportValidity();
      }
      return;
    }
    onChange({ q: String(fields.get("q") ?? "").trim(), from, to, stage: String(fields.get("stage") ?? "") });
  }

  return <form className="journal-filters" key={JSON.stringify(filters)} onSubmit={apply} onReset={event => {
    const end = event.currentTarget.elements.namedItem("to");
    if (end instanceof HTMLInputElement) end.setCustomValidity("");
    onChange({});
  }}>
    <label className="journal-search">Поиск заявок
      <input type="search" name="q" maxLength={100} defaultValue={filters.q} placeholder={mechanic ? "Номер, автомобиль, услуга" : "Номер, клиент, автомобиль"} />
    </label>
    <label>Дата визита с<input type="date" name="from" defaultValue={filters.from} onChange={event => {
      const end = event.currentTarget.form?.elements.namedItem("to");
      if (end instanceof HTMLInputElement) end.setCustomValidity("");
    }} /></label>
    <label>По<input type="date" name="to" defaultValue={filters.to} onChange={event => event.currentTarget.setCustomValidity("")} /></label>
    <label>Статус<select name="stage" defaultValue={filters.stage ?? ""}>
      <option value="">Все статусы</option>
      {Object.entries(journalStages).filter(([stage]) => !mechanic || stage !== "CANCELLED").map(([stage, label]) =>
        <option value={stage} key={stage}>{label}</option>)}
    </select></label>
    <div className="journal-filter-actions">
      <button className="crm-button" type="submit">Найти</button>
      <button className="crm-button crm-button--plain" type="reset">Сбросить</button>
    </div>
  </form>;
}

type JournalResultsProps = {
  entries: JournalRow[];
  search: string;
  selectedId?: number;
  mechanic: boolean;
  renderStage: (entry: Booking) => ReactNode;
  onOpenBooking?: () => void;
};

export function JournalResults({ entries, search, selectedId, mechanic, renderStage, onOpenBooking }: JournalResultsProps) {
  if (!entries.length) return <p className="journal-empty">Заявок по этим условиям нет.</p>;
  return <div className="journal-scroll" role="region" aria-label="Таблица заявок" tabIndex={0}>
    <table className="journal-table">
      <thead><tr><th scope="col">Заявка</th><th scope="col">Визит</th><th scope="col">Автомобиль и услуга</th>
        <th scope="col">Статус</th><th scope="col">{mechanic ? "Пост" : "Исполнитель"}</th></tr></thead>
      <tbody>{entries.map(entry => <tr key={entry.id} data-selected={entry.id === selectedId || undefined} onClick={event => {
        if (!(event.target instanceof Element) || event.target.closest("a,button,input,select,textarea")) return;
        const link = event.currentTarget.querySelector<HTMLAnchorElement>("th a");
        link?.focus({ preventScroll: true });
        link?.click();
      }}>
        <th scope="row"><Link to={{ search, hash: `#booking-${entry.id}` }} onClick={onOpenBooking}
          aria-current={entry.id === selectedId ? "true" : undefined}>№{entry.id}</Link></th>
        <td className="journal-visit"><time dateTime={`${entry.day}T${entry.time}:00+03:00`}>{journalDate(entry.day)}<br /><strong>{entry.time}</strong></time></td>
        <td><strong>{entry.car}</strong><span className="journal-secondary">{entry.serviceName}</span></td>
        <td>{renderStage(entry)}</td>
        <td><span>{entry.mechanic?.name ?? entry.post ?? "—"}</span>
          {entry.mechanic && entry.post && <span className="journal-secondary">{entry.post}</span>}</td>
      </tr>)}</tbody>
    </table>
  </div>;

}
