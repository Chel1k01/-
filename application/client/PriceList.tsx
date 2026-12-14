import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { hasCrmSection } from "../shared/crm-access";
import type { PriceEntry, Viewer } from "../shared/services";
import { AdminPage } from "./Admin";
import { api } from "./api";
import { rubles } from "./money";
import { PostsDirectory, ScheduleSettings } from "./OperatingSettings";

function PriceForm({ entry, onSave }: { entry?: PriceEntry; onSave: (saved: PriceEntry) => void }) {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setStatus("");
    setPending(true);
    try {
      const saved = await api<PriceEntry>(entry ? `price-list/${entry.id}` : "price-list", {
        method: entry ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "WORK", name: data.get("name"), description: data.get("description"),
          price: data.get("price"), active: data.has("active")
        })
      });
      onSave(saved);
      if (!entry) form.reset();
      setStatus(entry ? "Изменения сохранены." : "Позиция добавлена.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось сохранить позицию.");
    } finally {
      setPending(false);
    }
  }

  return <form className="card-form price-form" onSubmit={submit}>
    <fieldset disabled={pending}>
      <label>Название<input name="name" defaultValue={entry?.name} required maxLength={120} /></label>
      <label>Описание для каталога<textarea name="description" defaultValue={entry?.description} maxLength={500} rows={2} /></label>
      <label>Цена, ₽<input name="price" inputMode="decimal" pattern="[0-9]{1,7}([.,][0-9]{1,2})?" maxLength={10}
        defaultValue={entry?.price} required /></label>
      <label className="consent"><input name="active" type="checkbox" defaultChecked={entry?.active ?? true} />
        Доступна для записи и смет
      </label>
      <button className="btn btn-primary">{entry ? "Сохранить" : "Добавить"}</button>
    </fieldset>
    <p className="feedback" role="status">{status}</p>
  </form>;
}

export function ServiceOperatingPage({ viewer, settings }: { viewer: Viewer | null; settings: "posts" | "schedule" }) {
  return <AdminPage title={settings === "posts" ? "Посты" : "График работы"} viewer={viewer} section={settings}>
    {settings === "posts" ? <PostsDirectory /> : <ScheduleSettings showTitle={false} />}
  </AdminPage>;
}

export function PriceList({ viewer }: { viewer: Viewer | null }) {
  const [entries, setEntries] = useState<PriceEntry[]>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const allowed = hasCrmSection(viewer, "priceList");
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    api<PriceEntry[]>("price-list", { signal: controller.signal }).then(setEntries)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [allowed, reload]);

  function save(entry: PriceEntry) {
    setEntries(current => current?.some(item => item.id === entry.id)
      ? current.map(item => item.id === entry.id ? entry : item)
      : [...(current ?? []), entry]);
  }

  return <AdminPage title="Прайс-лист работ" viewer={viewer} section="priceList">
    <p>Изменения цен применяются при создании новых смет. Отключённые позиции остаются в истории.</p>
    {error && <><p className="feedback" role="alert">{error}</p>
      <button className="btn btn-ghost" onClick={() => { setError(""); setReload(value => value + 1); }}>Повторить загрузку</button>
    </>}
    {!entries && !error && <p role="status">Загрузка прайс-листа…</p>}
    {entries && <section className="price-section">
      {entries.filter(entry => entry.kind === "WORK").map(entry => <details className="request-details price-entry" key={entry.id}>
        <summary>{entry.name} · {rubles.format(entry.price)}{entry.active ? "" : " · Отключена"}</summary>
        {entry.active && hasCrmSection(viewer, "instructions") && <p><Link to={`/instruktsii/?service=${encodeURIComponent(entry.id)}`}>Документация Kia по услуге</Link></p>}
        <PriceForm entry={entry} onSave={save} />
      </details>)}
      <details className="request-details price-entry">
        <summary>Добавить работу</summary>
        <PriceForm onSave={save} />
      </details>
    </section>}
  </AdminPage>;
}
