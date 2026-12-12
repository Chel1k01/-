import { useEffect, useState, type CSSProperties } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { serviceCategoryLabels, type PublicService, type RequestedService, type ServiceCategory, type Viewer } from "../shared/services";
import { rubles } from "./money";
import { QuickServiceBooking } from "./QuickServiceBooking";
import { pagesDemo, publicAsset } from "./pages-mode";
import "./service-configurator.css";

const categories = Object.keys(serviceCategoryLabels) as ServiceCategory[];
const highlightedServices: Record<string, string> = { "oil-change": "Базовое ТО", "chassis-diagnostics": "Проверка подвески" };
const workSets = [
  {
    id: "wheel-knock", label: "Стучит колесо", title: "Проверка колеса и подвески", icon: "TIRES",
    description: "Осмотрим колесо, подвеску и узлы рулевого управления, чтобы найти источник стука.",
    works: ["wheel-tire-inspection", "chassis-diagnostics"]
  },
  {
    id: "brake-noise", label: "Скрип при торможении", title: "Проверка тормозов", icon: "REPAIR",
    description: "Проверим износ колодок, дисков и состояние суппортов. По результатам предложим дальнейшие работы.",
    works: ["brake-pad-inspection", "brake-disc-inspection"]
  },
  {
    id: "check-engine", label: "Горит Check Engine", title: "Диагностика двигателя", icon: "DIAGNOSTICS",
    description: "Считаем коды ошибок и проверим доступные цепи датчиков по результатам диагностики.",
    works: ["obd-scan", "engine-wiring-check"]
  },
  {
    id: "wheel-shake", label: "Вибрация на скорости", title: "Проверка шин и дисков", icon: "TIRES",
    description: "Осмотрим шины, проверим и измерим биение колёс.",
    works: ["wheel-tire-inspection", "wheel-runout-check"]
  },
  {
    id: "slow-start", label: "Машина плохо заводится", title: "Проверка системы запуска", icon: "DIAGNOSTICS",
    description: "Измерим параметры аккумулятора и стартера, считаем ошибки блока управления.",
    works: ["battery-start-check", "obd-scan"]
  },
  {
    id: "car-pulls", label: "Машину тянет в сторону", title: "Проверка геометрии колёс", icon: "TIRES",
    description: "Проверим давление и шины, замерим углы установки колёс на стенде.",
    works: ["wheel-tire-inspection", "steering-angles-check"]
  },
  {
    id: "detailing", label: "Детейлинг", title: "Детейлинг кузова и салона", icon: "WASH",
    description: "Подготовим кузов к полировке и тщательно очистим салон.",
    works: ["wash", "detail-polish", "detail-interior"]
  }
] as const satisfies readonly {
  id: string; label: string; title: string; icon: ServiceCategory; description: string; works: readonly string[];
}[];

type WorkImage = { src: string; alt: string; before: string };

const workImages: Record<string, WorkImage> = {
  wash: { src: "/images/detail-after.webp", before: "/images/detail-before.webp", alt: "Кузов Kia после мойки" },
  "detail-polish": { src: "/images/detail-polish.webp", before: "/images/detail-polish-before.webp", alt: "Лакокрасочное покрытие Kia после полировки" },
  "detail-interior": { src: "/images/detail-interior.webp", before: "/images/detail-interior-before.webp", alt: "Салон Kia после химчистки" },
  body: { src: "/images/detail-body.webp", before: "/images/detail-body-before.webp", alt: "Кузовная деталь Kia после ремонта" }
};

export function workDuration(minutes: number | null) {
  if (minutes === null) return "Уточним срок";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours} ч${remainder ? ` ${remainder} мин` : ""}` : `${minutes} мин`;
}

export function workTotals(entries: RequestedService[]) {
  return entries.reduce((result, item) => ({
    work: result.work + item.workPrice,
    parts: result.parts + item.partsPrice,
    duration: result.duration === null || item.durationMinutes === null ? null : result.duration + item.durationMinutes
  }), { work: 0, parts: 0, duration: 0 } as { work: number; parts: number; duration: number | null });
}

export function workBookingPath(entries: RequestedService[], pathname = "/zapis/") {
  const query = new URLSearchParams(entries.map(item => ["services", item.id]));
  return entries.length ? `${pathname}?${query}` : pathname;
}

const symbols: Record<ServiceCategory, string> = {
  MAINTENANCE: "M21 7a5 5 0 0 1-7 5L6 20l-3-3 8-8a5 5 0 0 1 5-7l-3 3 3 3 5-1Z",
  DIAGNOSTICS: "M10 17a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm4-2 6 5M7 11h6m-3-3v6",
  REPAIR: "M5 8a7 7 0 1 0 14 0M5 8a7 7 0 1 1 14 0M9 10h6m-6 4h6",
  TIRES: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-5v-2m0 2 2 1m-2-1-2 1",
  WASH: "M12 3c2 4 6 6 6 10a6 6 0 1 1-12 0c0-4 4-6 6-10Zm-3 11a3 3 0 0 0 3 3",
  BODY: "M3 16v-4l2-1 2-4h10l2 4 2 1v4H3Zm3 0v2m12-2v2M5 12h14",
  OTHER: "M4 5h16v14H4zM8 9h8m-8 4h8"
};

function WorkIcon({ category }: { category: ServiceCategory }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={symbols[category]} /></svg>;
}

function WorkResult({ photo, serviceName, open }: { photo: WorkImage; serviceName: string; open: boolean }) {
  const [position, setPosition] = useState(50);
  const [opened, setOpened] = useState(open);
  useEffect(() => {
    if (open) setOpened(true);
  }, [open]);

  return <div className="work-card-media" inert={!open}>
    <div>
      {(open || opened) && <figure className="work-result">
        <div className="work-comparison-figure" style={{ "--comparison": `${position}%` } as CSSProperties}>
          <img src={publicAsset(photo.src)} alt={photo.alt} loading="lazy" decoding="async" />
          <img className="work-comparison-before" src={publicAsset(photo.before)} alt={`Автомобиль до работы «${serviceName}»`} loading="lazy" decoding="async" />
          <span className="work-comparison-label work-comparison-label--before">До</span>
          <span className="work-comparison-divider" aria-hidden="true" />
          <input type="range" min="0" max="100" value={position} onChange={event => setPosition(Number(event.currentTarget.value))} aria-label={`Сравнить до и после. ${serviceName}`} />
          <span className="work-comparison-label">После</span>
        </div>
        <figcaption>Демонстрационная иллюстрация</figcaption>
      </figure>}
    </div>
  </div>;
}

function WorkCard({ item, checked, limitReached, onToggle, onQuick }: {
  item: PublicService; checked: boolean; limitReached: boolean; onToggle: (id: string) => void; onQuick?: (item: PublicService) => void;
}) {
  const photo = workImages[item.id];
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const mediaOpen = Boolean(photo && (checked || hover || focus));

  return <li className="work-card" id={item.slug ?? undefined} data-selected={checked} data-media-open={mediaOpen}
    onPointerEnter={photo ? event => { if (event.pointerType !== "touch") setHover(true); } : undefined}
    onPointerLeave={photo ? () => setHover(false) : undefined}
    onFocus={photo ? () => setFocus(true) : undefined}
    onBlur={photo ? event => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocus(false);
    } : undefined}>
    <label className="work-choice">
      <input type="checkbox" checked={checked} onChange={() => onToggle(item.id)} disabled={!checked && limitReached} />
      <span className="work-icon"><WorkIcon category={item.category} /></span>
      <span className="work-item-copy"><strong>{item.name}</strong>{item.description && <span>{item.description}</span>}
        {highlightedServices[item.id] && <small className="work-item-tag">{highlightedServices[item.id]}</small>}
      </span>
      <span className="work-item-facts"><strong>от {rubles.format(item.workPrice + item.partsPrice)}</strong><span>{workDuration(item.durationMinutes)}</span>{item.demoPrice && <small>Демо-цена</small>}</span>
    </label>
    {onQuick && <button className="work-card-quick" type="button" onClick={() => onQuick(item)}>Быстрая запись<span className="work-sr-only">: {item.name}</span></button>}
    {photo && <WorkResult photo={photo} serviceName={item.name} open={mediaOpen} />}
  </li>;
}

function WorkSets({ entries, canBook }: { entries: PublicService[]; canBook: boolean }) {
  const [choice, setChoice] = useState<string>(workSets[0].id);
  const byId = new Map(entries.map(item => [item.id, item]));
  const available = workSets.flatMap(set => {
    const items = set.works.flatMap(id => byId.get(id) ?? []);
    return items.length === set.works.length ? [{ ...set, items }] : [];
  });
  const set = available.find(item => item.id === choice) ?? available[0];
  if (!set) return <p className="work-empty" role="status">Наборы временно недоступны.</p>;
  const totals = workTotals(set.items);

  return <section className="work-set-builder" aria-label="Готовые наборы работ">
    <fieldset className="work-set-options">
      <legend>Признаки поломки</legend>
      {available.filter(item => item.id !== "detailing").map(item =>
        <button className="work-set-option" type="button" key={item.id} aria-pressed={item.id === set.id}
          aria-controls="work-set-preview" onClick={() => setChoice(item.id)}>
          <WorkIcon category={item.icon} /><span>{item.label}</span>
        </button>
      )}
      {available.some(item => item.id === "detailing") && <button className="work-set-option work-set-option--detailing" type="button"
        aria-pressed={set.id === "detailing"} aria-controls="work-set-preview" onClick={() => setChoice("detailing")}>
        <WorkIcon category="WASH" /><span>Детейлинг</span>
      </button>}
    </fieldset>
    <article className="work-set-preview" id="work-set-preview">
      <div aria-live="polite">
        <h3>{set.title}</h3>
        <p>{set.description}</p>
        <ul className="work-set-list">{set.items.map(item => <li key={item.id}>{item.name}</li>)}</ul>
        <dl className="work-set-totals"><div><dt>Стоимость от</dt><dd>{rubles.format(totals.work + totals.parts)}</dd></div>
          <div><dt>Ориентир по времени</dt><dd>{workDuration(totals.duration)}</dd></div></dl>
        {set.items.some(item => item.demoPrice) && <p className="work-set-note">Демонстрационные расценки</p>}
      </div>
      {!pagesDemo && (canBook ? <Link className="work-primary" to={workBookingPath(set.items)}>Записаться на этот набор</Link>
        : <Link className="work-secondary" to="/vhod/">Войти как клиент</Link>)}
    </article>
  </section>;
}

export type PublicCatalog = { entries?: PublicService[]; error?: string };

export function ServiceConfigurator({ entries, error, viewer, full = false }: PublicCatalog & { viewer: Viewer | null; full?: boolean }) {
  const canBook = !pagesDemo && (!viewer || viewer.role === "CLIENT");
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const showSets = !full || params.get("view") === "sets";
  const [selectedIds, setSelectedIds] = useState<string[]>(() => [...new Set(params.getAll("services"))].slice(0, 20));
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ServiceCategory | "">("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxTime, setMaxTime] = useState("");
  const [disclosures, setDisclosures] = useState<Partial<Record<ServiceCategory, boolean>>>({});
  const [quick, setQuick] = useState<PublicService>();

  const selected = selectedIds.flatMap(id => entries?.find(item => item.id === id) ?? []);
  const totals = workTotals(selected);
  const amount = totals.work + totals.parts;
  const query = search.trim().toLocaleLowerCase("ru-RU");
  const hasFilters = Boolean(query || category || maxPrice || maxTime);
  const visible = showSets ? undefined : entries?.filter(item => {
    const text = `${item.name} ${item.description ?? ""} ${serviceCategoryLabels[item.category]}`.toLocaleLowerCase("ru-RU");
    return (!query || text.includes(query)) && (!category || category === item.category) &&
      (!maxPrice || item.workPrice + item.partsPrice <= Number(maxPrice)) &&
      (!maxTime || item.durationMinutes !== null && item.durationMinutes <= Number(maxTime));
  });
  const anchored = !showSets && hash ? entries?.find(item => `#${item.slug}` === hash) : undefined;

  useEffect(() => {
    if (!anchored?.slug) return;
    document.getElementById(anchored.slug)?.scrollIntoView({ block: "nearest" });
  }, [anchored]);

  function toggle(id: string) {
    setSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : current.length < 20 ? [...current, id] : current);
  }

  function changeView(sets: boolean) {
    if (sets === showSets) return;
    const next = new URLSearchParams(params);
    if (sets) next.set("view", "sets");
    else next.delete("view");
    setParams(next, { preventScrollReset: true });
  }

  return <section className={`service-configurator garage-shell${full ? " service-configurator--full" : ""}`} aria-labelledby="garage-services-title" id="uslugi-i-ceny">
    <header className="work-config-head">
      {full ? <h1 id="garage-services-title">Услуги и цены</h1> : <h2 id="garage-services-title">Услуги и цены</h2>}
      {!full && <Link className="work-secondary" to="/uslugi/">Весь прайс</Link>}
    </header>
    <p className="work-config-intro">{showSets ? "Выберите, что беспокоит. Сайт подскажет, с каких проверок начать." : "Выберите работы. Смету и наличие деталей мастер подтвердит после осмотра."}</p>
    {full && <div className="work-format" role="group" aria-label="Режим прайс-листа">
      <button className="work-secondary" type="button" aria-pressed={!showSets} onClick={() => changeView(false)}>Отдельные услуги</button>
      <button className="work-secondary" type="button" aria-pressed={showSets} onClick={() => changeView(true)}>Наборы по симптомам</button>
    </div>}

    {!showSets && <div className="work-filters" aria-label="Фильтры прайс-листа">
      <label>Поиск<input type="search" value={search} onChange={event => { setSearch(event.currentTarget.value); setDisclosures({}); }} placeholder="Например, масло или тормоза" /></label>
      <label>Категория<select value={category} onChange={event => { setCategory(event.currentTarget.value as ServiceCategory | ""); setDisclosures({}); }}>
        <option value="">Все услуги</option>{categories.map(value => <option key={value} value={value}>{serviceCategoryLabels[value]}</option>)}</select></label>
      <label>Стоимость<select value={maxPrice} onChange={event => { setMaxPrice(event.currentTarget.value); setDisclosures({}); }}>
        <option value="">Любая</option><option value="3000">До 3 000 ₽</option><option value="6000">До 6 000 ₽</option><option value="10000">До 10 000 ₽</option></select></label>
      <label>Время<select value={maxTime} onChange={event => { setMaxTime(event.currentTarget.value); setDisclosures({}); }}>
        <option value="">Любое</option><option value="45">До 45 минут</option><option value="60">До 1 часа</option><option value="120">До 2 часов</option></select></label>
      {hasFilters && <button type="button" className="work-card-quick" onClick={() => {
        setSearch(""); setCategory(""); setMaxPrice(""); setMaxTime(""); setDisclosures({});
      }}>Сбросить</button>}
    </div>}

    {error && <p className="work-error" role="alert">Прайс пока недоступен. <Link to="/zapis/">Перейти к записи</Link></p>}
    {!error && entries === undefined && <div className="work-loading" role="status"><span className="work-sr-only">Загружаем прайс</span><i /><i /><i /></div>}
    {visible?.length === 0 && <p className="work-empty" role="status">По этим условиям услуг нет.</p>}
    {entries && (showSets ? <WorkSets entries={entries} canBook={canBook} /> : <div className="work-config-grid">
      <div className="work-listings" aria-label="Работы">
        {categories.map(key => {
          const list = visible?.filter(item => item.category === key) ?? [];
          if (!list.length) return null;
          const starting = list.reduce((lowest, item) => item.workPrice + item.partsPrice < lowest.workPrice + lowest.partsPrice ? item : lowest);
          const pickedInCategory = selected.filter(item => item.category === key);
          const categoryTotals = workTotals(pickedInCategory);
          const open = disclosures[key] ?? (hasFilters || key === "MAINTENANCE" || key === anchored?.category);
          return <section className="work-category" key={key} data-open={open}>
            <h2><button type="button" aria-expanded={open} aria-controls={`work-category-${key}`} onClick={() => setDisclosures(current => ({ ...current, [key]: !open }))}>
              <span><WorkIcon category={key} />{serviceCategoryLabels[key]}</span><span className="work-category-count">от {rubles.format(starting.workPrice + starting.partsPrice)} · {workDuration(starting.durationMinutes)}</span><span className="work-fold-icon" aria-hidden="true" />
            </button></h2>
            <div className="work-disclosure" inert={!open} id={`work-category-${key}`}>
              <ul>{list.map(item => <WorkCard key={item.id} item={item} checked={selectedIds.includes(item.id)}
                limitReached={selectedIds.length >= 20} onToggle={toggle} onQuick={canBook ? setQuick : undefined} />)}
                {pickedInCategory.length > 0 && <li className="work-group-totals">
                  <p>Выбрано {pickedInCategory.length} · от <strong>{rubles.format(categoryTotals.work + categoryTotals.parts)}</strong></p>
                  {canBook && <Link className="work-card-quick" to={workBookingPath(pickedInCategory)}>Записаться на эти работы</Link>}
                </li>}
                {key === "REPAIR" && <li className="work-group-note">Перед ремонтом согласуем работы и запчасти по смете.</li>}
              </ul>
            </div>
          </section>;
        })}
      </div>
      <aside className="work-summary" aria-labelledby="work-summary-title">
        <div className="work-summary-label"><h3 id="work-summary-title">Ваш набор</h3>{selected.length >= 20 && <span>Лимит 20 работ</span>}</div>
        {selected.length ? <ul className="work-summary-rows">{selected.map(item => <li key={item.id}><span>{item.name}</span><button type="button" onClick={() => toggle(item.id)} aria-label={`Убрать «${item.name}»`}>×</button></li>)}</ul> : <p className="work-summary-empty">Отметьте нужные работы в списке.</p>}
        <dl><div><dt>Работа</dt><dd>{rubles.format(totals.work)}</dd></div><div><dt>Запчасти</dt><dd>{rubles.format(totals.parts)}</dd></div><div><dt>Ориентир по сроку</dt><dd>{selected.length ? workDuration(totals.duration) : "—"}</dd></div></dl>
        <div className="work-summary-total"><span>Предварительно</span><output aria-live="polite"><span key={amount}>{selected.length ? `от ${rubles.format(amount)}` : "—"}</span></output></div>
        {!pagesDemo && (canBook ? (selected.length ? <Link className="work-primary" to={workBookingPath(selected)}>Записаться с этим набором</Link>
          : <button className="work-primary" type="button" disabled>Записаться с этим набором</button>) : <Link className="work-secondary" to="/vhod/">Войти как клиент</Link>)}
        {selected.some(item => item.demoPrice) && <p className="work-summary-note">Часть расценок в наборе демонстрационная.</p>}
      </aside>
    </div>)}
    {quick && <QuickServiceBooking service={quick} viewer={viewer} onClose={() => setQuick(undefined)} />}
  </section>;
}
