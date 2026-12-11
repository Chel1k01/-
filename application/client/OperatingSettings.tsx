import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { hourLabel, weekdays, type ServicePostSettings, type WorkHours, type WorkWeek } from "../shared/services";
import { api } from "./api";
import "./post-directory.css";

type Mechanic = { id: number; name: string };
const json = { "Content-Type": "application/json" };
const clockHours = Array.from({ length: 25 }, (_, hour) => hour);

function WeekFields({ week, onDayChange, disabled }: {
  week: WorkWeek; onDayChange: (index: number, window: WorkHours | null) => void; disabled: boolean;
}) {
  return weekdays.map((weekday, index) => {
    const day = week[index];
    return <fieldset className="schedule-day" key={weekday} disabled={disabled}>
      <legend>{weekday}</legend>
      <label className="consent"><input type="checkbox" checked={!day}
        onChange={event => onDayChange(index, event.target.checked ? null : { start: 10, end: 22 })} />Выходной</label>
      {day && <>
        <label>Открытие<select value={day.start} onChange={event => onDayChange(index, { ...day, start: Number(event.target.value) })}>
          {clockHours.slice(0, 24).map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
        </select></label>
        <label>Закрытие<select value={day.end} onChange={event => onDayChange(index, { ...day, end: Number(event.target.value) })}>
          {clockHours.slice(1).map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
        </select></label>
      </>}
    </fieldset>;
  });
}

function PostForm({ entry, available, commonWeek, onSave, close }: {
  entry?: ServicePostSettings; available: Mechanic[]; commonWeek: WorkWeek;
  onSave: (item: ServicePostSettings) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [week, setWeek] = useState<WorkWeek | null>(entry?.week ?? null);
  const [mechanicIds, setMechanicIds] = useState(entry?.mechanics.filter(item => item.available).map(item => item.id) ?? []);

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => { if (node?.open) node.close(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const saved = await api<ServicePostSettings>(entry ? `posts/${encodeURIComponent(entry.id)}` : "posts", {
        method: entry ? "PATCH" : "POST", headers: json,
        body: JSON.stringify({ name: values.get("name"), active: values.has("active"), profile: values.get("profile"), mechanicIds, week })
      });
      onSave(saved);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить пост.");
    } finally {
      setPending(false);
    }
  }

  return <dialog className="post-directory-dialog" ref={dialog} aria-labelledby="post-directory-title" onCancel={event => {
    event.preventDefault();
    if (!pending) close();
  }}>
    <header>
      <h2 id="post-directory-title">{entry ? entry.name : "Новый пост"}</h2>
      <button className="crm-button crm-button--plain" type="button" disabled={pending} onClick={close}>Закрыть</button>
    </header>
    <form onSubmit={submit}>
      <fieldset className="post-directory-fields" disabled={pending}>
        <label>Название поста<input name="name" defaultValue={entry?.name} required maxLength={80} autoFocus /></label>
        <label>Профиль<input name="profile" defaultValue={entry?.profile} maxLength={140} placeholder="Например, диагностика и ТО" /></label>
        <label className="consent"><input name="active" type="checkbox" defaultChecked={entry?.active ?? true} />Доступен для назначений</label>
      </fieldset>
      <fieldset className="post-directory-mechanics" disabled={pending}>
        <legend>Закреплённые механики</legend>
        <p>Если список пуст, доступен любой активный механик.</p>
        <div className="post-directory-mechanic-options">{available.map(person =>
          <label className="consent" key={person.id}>
            <input type="checkbox" checked={mechanicIds.includes(person.id)} onChange={event => setMechanicIds(current =>
              event.target.checked ? [...current, person.id] : current.filter(id => id !== person.id)
            )} />{person.name}
          </label>
        )}</div>
        {entry?.mechanics.some(item => !item.available) &&
          <p className="muted">Недоступные сотрудники: {entry.mechanics.filter(item => !item.available).map(item => item.name).join(", ")}.</p>}
        {!available.length && <p>В справочнике пока нет активных механиков.</p>}
      </fieldset>
      <fieldset className="post-directory-shifts" disabled={pending}>
        <legend>Рабочие смены</legend>
        <label className="consent">
          <input type="checkbox" checked={week !== null} onChange={event => setWeek(event.target.checked ? commonWeek : null)} />
          Индивидуальные смены поста
        </label>
        <p>{week ? "Часы смен ограничены общим графиком сервиса." : "Пост работает по общему графику сервиса."}</p>
        {week && <div className="schedule-form">
          <WeekFields week={week} disabled={pending} onDayChange={(index, window) => setWeek(current =>
            current?.map((day, position) => index === position ? window : day) ?? null)} />
        </div>}
      </fieldset>
      {error && <p className="feedback" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={pending}>{pending ? "Сохраняем…" : entry ? "Сохранить пост" : "Добавить пост"}</button>
    </form>
  </dialog>;
}

export function PostsDirectory() {
  const [entries, setEntries] = useState<ServicePostSettings[]>();
  const [available, setAvailable] = useState<Mechanic[]>([]);
  const [commonWeek, setCommonWeek] = useState<WorkWeek>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [scheduleFilter, setScheduleFilter] = useState("");
  const [selected, setSelected] = useState<ServicePostSettings | "new">();
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([api<ServicePostSettings[]>("posts", options), api<Mechanic[]>("mechanics", options), api<{ week: WorkWeek }>("work-schedule", options)])
      .then(([posts, mechanics, schedule]) => {
        setEntries(posts);
        setAvailable(mechanics);
        setCommonWeek(schedule.week);
        setError("");
      }).catch(problem => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [revision]);

  function close() {
    setSelected(undefined);
    requestAnimationFrame(() => opener.current?.focus());
  }

  function save(item: ServicePostSettings) {
    setEntries(current => [...(current ?? []).filter(entry => entry.id !== item.id), item]
      .sort((left, right) => left.name.localeCompare(right.name, "ru", { numeric: true })));
    setStatus(`Настройки поста «${item.name}» сохранены.`);
    close();
  }

  const query = search.trim().toLocaleLowerCase("ru");
  const matches = entries?.filter(post => {
    const matchesText = !query || [post.name, post.profile, ...post.mechanics.map(person => person.name)].some(label =>
      label.toLocaleLowerCase("ru").includes(query));
    return matchesText && (!activeFilter || (activeFilter === "active") === post.active) &&
      (!scheduleFilter || (scheduleFilter === "own") === Boolean(post.week));
  });

  return <section className="post-directory" aria-label="Справочник постов">
    <div className="post-directory-toolbar">
      <label>Поиск<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Пост, профиль или механик" /></label>
      <label>Статус<select value={activeFilter} onChange={event => setActiveFilter(event.target.value)}>
        <option value="">Все</option><option value="active">Доступные</option><option value="inactive">Отключённые</option>
      </select></label>
      <label>График<select value={scheduleFilter} onChange={event => setScheduleFilter(event.target.value)}>
        <option value="">Любой</option><option value="common">Общий</option><option value="own">Индивидуальный</option>
      </select></label>
      <button type="button" className="crm-button crm-button--primary" disabled={!commonWeek} onClick={event => {
        opener.current = event.currentTarget;
        setSelected("new");
      }}>Добавить пост</button>
    </div>
    {!entries && !error && <p role="status">Загружаем посты…</p>}
    {error && <><p className="feedback" role="alert">{error}</p>
      <button type="button" className="btn btn-ghost" onClick={() => { setError(""); setRevision(value => value + 1); }}>Повторить загрузку</button>
    </>}
    {status && <p className="feedback" role="status">{status}</p>}
    {matches && (matches.length ? <div className="work-order-table">
      <table><thead><tr><th scope="col">Пост</th><th scope="col">Профиль</th><th scope="col">Механики</th>
        <th scope="col">Смены</th><th scope="col">Статус</th></tr></thead>
        <tbody>{matches.map(post => <tr key={post.id}>
          <th scope="row"><button type="button" className="post-directory-record" onClick={event => {
            opener.current = event.currentTarget;
            setSelected(post);
          }}>{post.name}</button></th>
          <td>{post.profile || "—"}</td>
          <td>{post.mechanics.length ? post.mechanics.map(person => person.name + (person.available ? "" : " (недоступен)")).join(", ") : "Любой доступный"}</td>
          <td>{post.week ? `${post.week.filter(Boolean).length} дн. в неделю` : "Общий график"}</td>
          <td><span className="post-directory-status" data-active={post.active}>{post.active ? "Доступен" : "Отключён"}</span></td>
        </tr>)}</tbody>
      </table>
    </div> : <p>Посты по выбранным фильтрам не найдены.</p>)}
    {selected && commonWeek && <PostForm key={selected === "new" ? "new" : selected.id} entry={selected === "new" ? undefined : selected}
      available={available} commonWeek={commonWeek} onSave={save} close={close} />}
  </section>;
}

export function ScheduleSettings({ showTitle = true }: { showTitle?: boolean } = {}) {
  const [week, setWeek] = useState<WorkWeek>();
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<{ week: WorkWeek }>("work-schedule", { signal: controller.signal }).then(result => setWeek(result.week))
      .catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    return () => controller.abort();
  }, [revision]);

  function setDay(index: number, hours: WorkHours | null) {
    setWeek(current => current?.map((day, position) => position === index ? hours : day));
    setStatus("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setStatus("");
    try {
      const result = await api<{ week: WorkWeek }>("work-schedule", {
        method: "PUT", headers: json, body: JSON.stringify({ week })
      });
      setWeek(result.week);
      setStatus("График сохранён.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось сохранить график.");
    } finally {
      setPending(false);
    }
  }

  return <section className="price-section">
    {showTitle && <h2>График работы</h2>}
    <p>Часы указаны по Москве. Новый график применяется к новым записям и переносам. Ранее назначенные визиты остаются в календаре.</p>
    {!week && !status && <p role="status">Загрузка графика…</p>}
    {!week && status && <button type="button" className="btn btn-ghost" onClick={() => { setStatus(""); setRevision(value => value + 1); }}>Повторить загрузку</button>}
    {week && <form onSubmit={save} className="schedule-form">
      <WeekFields week={week} onDayChange={setDay} disabled={pending} />
      <button className="btn btn-primary" disabled={pending}>Сохранить график</button>
    </form>}
    <p className="feedback" role="status">{status}</p>
  </section>;
}

export function PublicSchedule({ compact = false }: { compact?: boolean }) {
  const [week, setWeek] = useState<WorkWeek>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<{ week: WorkWeek }>("work-schedule", { signal: controller.signal }).then(result => setWeek(result.week))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  if (!week) return failed ? <p className="muted">График временно недоступен.</p> : null;
  const first = week[0];
  if (first && week.every(day => day?.start === first.start && day.end === first.end)) {
    return compact ? <div className="facts"><div><b>{hourLabel(first.start)}–{hourLabel(first.end)}</b>ежедневно</div></div>
      : <p>Ежедневно с {hourLabel(first.start)} до {hourLabel(first.end)} МСК.</p>;
  }
  if (compact) return <Link to="/kontakty/">График работы по дням</Link>;
  return <dl className="prices">{weekdays.map((weekday, index) => {
    const day = week[index];
    return <div key={weekday}><dt>{weekday}</dt><dd>{day ? `${hourLabel(day.start)}–${hourLabel(day.end)} МСК` : "Выходной"}</dd></div>;
  })}</dl>;
}
