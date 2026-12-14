import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { hasCrmSection } from "../shared/crm-access";
import type { PriceEntry, Viewer } from "../shared/services";
import { AdminPage } from "./Admin";
import { api } from "./api";
import { rubles } from "./money";
import { PostsDirectory, ScheduleSettings } from "./OperatingSettings";
import "./price-directory.css";

function PriceDialog({ entry, hasInstructions, onSave, onClose }: {
  entry: PriceEntry | null; hasInstructions: boolean; onSave: (saved: PriceEntry) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");

  useLayoutEffect(() => {
    const target = dialog.current;
    const trigger = document.activeElement;
    target?.showModal();
    return () => {
      if (target?.open) target.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  function close() {
    if (pending) return;
    dialog.current?.close();
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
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
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось сохранить позицию.");
    } finally {
      setPending(false);
    }
  }

  return <dialog className="price-directory-dialog" ref={dialog} aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
    }}>
    <header>
      <h2 id={heading}>{entry ? "Редактирование работы" : "Новая работа"}</h2>
      <button className="btn btn-ghost" type="button" onClick={close} disabled={pending}>Закрыть</button>
    </header>
    <form className="price-directory-form" onSubmit={submit}>
      <fieldset disabled={pending}>
        <label>Название<input name="name" defaultValue={entry?.name} required maxLength={120} autoFocus /></label>
        <label>Описание для каталога<textarea name="description" defaultValue={entry?.description} maxLength={500} rows={3} /></label>
        <label>Цена, ₽<input name="price" inputMode="decimal" pattern="[0-9]{1,7}([.,][0-9]{1,2})?" maxLength={10}
          defaultValue={entry?.price} required /></label>
        <label className="consent"><input name="active" type="checkbox" defaultChecked={entry?.active ?? true} />
          Доступна для записи и смет
        </label>
        {entry?.active && hasInstructions && <Link to={`/instruktsii/?service=${encodeURIComponent(entry.id)}`}>Инструкция по услуге</Link>}
        <div className="price-directory-form-actions">
          <button type="submit" className="btn btn-primary">{pending ? "Сохраняем…" : entry ? "Сохранить" : "Добавить"}</button>
          <button type="button" className="btn btn-ghost" onClick={close}>Отмена</button>
        </div>
      </fieldset>
      {status && <p className="feedback" role="alert">{status}</p>}
    </form>
  </dialog>;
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
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("all");
  const [editor, setEditor] = useState<PriceEntry | null>();
  const [notice, setNotice] = useState("");
  const allowed = hasCrmSection(viewer, "priceList");
  const query = search.trim().toLocaleLowerCase("ru");
  const works = entries?.filter(entry => entry.kind === "WORK" &&
    (availability === "all" || entry.active === (availability === "active")) &&
    [entry.name, entry.description ?? "", entry.id].some(value => value.toLocaleLowerCase("ru").includes(query)));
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
    setNotice(editor ? "Изменения сохранены." : "Работа добавлена.");
    setEditor(undefined);
  }

  return <AdminPage title="Прайс-лист работ" viewer={viewer} section="priceList">
    <p>Изменения цен применяются при создании новых смет. Отключённые позиции остаются в истории.</p>
    {error && <><p className="feedback" role="alert">{error}</p>
      <button className="btn btn-ghost" onClick={() => { setError(""); setReload(value => value + 1); }}>Повторить загрузку</button>
    </>}
    {!entries && !error && <p role="status">Загрузка прайс-листа…</p>}
    {works && <section className="price-directory" aria-label="Работы">
      <div className="price-directory-toolbar">
        <label>Поиск работ<input type="search" value={search} placeholder="Название, описание или код"
          onChange={event => setSearch(event.currentTarget.value)} /></label>
        <label>Доступность<select value={availability} onChange={event => setAvailability(event.currentTarget.value)}>
          <option value="all">Все работы</option><option value="active">Доступные</option><option value="inactive">Отключённые</option>
        </select></label>
        <button type="button" className="btn btn-primary" onClick={() => { setNotice(""); setEditor(null); }}>Добавить работу</button>
      </div>
      {notice && <p className="feedback" role="status">{notice}</p>}
      {works.length ? <div className="price-directory-table" role="region" aria-label="Таблица работ" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Работа</th><th scope="col">Цена</th><th scope="col">Доступность</th></tr></thead>
          <tbody>{works.map(entry => <tr key={entry.id}>
            <th scope="row"><button type="button" onClick={() => { setNotice(""); setEditor(entry); }}>{entry.name}</button></th>
            <td>{rubles.format(entry.price)}</td><td><span className="price-directory-status" data-active={entry.active}>{entry.active ? "Доступна" : "Отключена"}</span></td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="price-directory-empty">По этим условиям работ нет.</p>}
    </section>}
    {editor !== undefined && <PriceDialog entry={editor} key={editor?.id ?? "new"} hasInstructions={hasCrmSection(viewer, "instructions")}
      onSave={save} onClose={() => setEditor(undefined)} />}
  </AdminPage>;
}
