import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { hasCrmSection, shopCrmSections } from "../shared/crm-access";
import {
  shopAdminPageSize, shopCategories, shopFitLabels, shopMakes, shopPhotoSets, shopStatuses, shopTransitions,
  type ShopAdmin, type ShopCategory, type ShopFit, type ShopOffer, type ShopOrder, type ShopPart,
  type ShopBrand, type ShopPickup, type ShopStatus, type ShopSupplier
} from "../shared/parts-shop";
import type { Viewer } from "../shared/services";
import { api, ApiError } from "./api";
import { rubles } from "./money";
import "./parts-shop-crm.css";

const statuses = Object.keys(shopStatuses) as ShopStatus[];
const categories = Object.keys(shopCategories) as ShopCategory[];
const orderDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });
const methodNames = { PICKUP: "Самовывоз", DELIVERY: "Доставка" } as const;
const directories = { brands: "Бренды", suppliers: "Поставщики", places: "Пункты выдачи" } as const;
type Directory = keyof typeof directories;
type AdminSection = "parts" | Directory;
type Editor = number | "new" | undefined;
export const partsCrmPages = {
  orders: { path: "/magazin-crm/zakazy/", title: "Заказы запчастей" },
  parts: { path: "/magazin-crm/zapchasti/", title: "Запчасти и предложения" },
  suppliers: { path: "/magazin-crm/postavshchiki/", title: "Поставщики" },
  brands: { path: "/magazin-crm/brendy/", title: "Бренды деталей" },
  places: { path: "/magazin-crm/punkty-vydachi/", title: "Пункты выдачи" }
} as const;
const json = { "Content-Type": "application/json" };
const firstCarYear = 1980;
const lastCarYear = new Date().getUTCFullYear() + 1;

function openFromRow(event: MouseEvent<HTMLTableRowElement>, open: () => void) {
  event.currentTarget.querySelector("button")?.focus({ preventScroll: true });
  open();
}

function StatusPill({ status }: { status: ShopStatus }) {
  return <span className="shop-crm-status" data-status={status}>{shopStatuses[status]}</span>;
}

function ShopRecordDialog({ title, badge, close, children }: { title: string; badge?: ReactNode; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  function dismiss() {
    dialog.current?.close();
    close();
    if (opener.current?.isConnected && opener.current !== document.body) opener.current.focus({ preventScroll: true });
    else document.getElementById("shop-crm-title")?.focus({ preventScroll: true });
  }

  return <dialog className="shop-crm-dialog" ref={dialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="shop-crm-dialog-heading">
      <div><h2 id={titleId}>{title}</h2>{badge}</div>
      <button className="crm-button crm-button--plain" type="button" autoFocus onClick={dismiss}>Закрыть</button>
    </header>
    <div className="shop-crm-dialog-body">{children}</div>
  </dialog>;
}

function OrderDetail({ order, onSaved, onRefresh }: {
  order: ShopOrder; onSaved: (order: ShopOrder) => void; onRefresh: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const availableStatuses = [order.status, ...shopTransitions[order.status]];
  const vehicle = order.vehicle;
  const delivery = order.method === "PICKUP" ? order.pickup : order.address;
  const date = (at: string) => orderDate.format(new Date(at));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || stale) return;
    const values = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const saved = await api<ShopOrder>(`shop/work/orders/${order.id}`, {
        method: "PATCH", headers: json, body: JSON.stringify({
          status: values.get("status"), managerNote: values.get("managerNote"), revision: order.revision
        })
      });
      onSaved(saved);
    } catch (problem) {
      setStale(problem instanceof ApiError && problem.status === 409);
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить заказ.");
    } finally {
      setPending(false);
    }
  }

  return <article className="shop-crm-order-detail">
    <dl className="shop-crm-order-fields">
      <div><dt>Клиент</dt><dd>{order.name}</dd></div>
      <div><dt>Телефон</dt><dd><a href={`tel:${order.phone}`}>{order.phone}</a></dd></div>
      <div><dt>Получение</dt><dd>{methodNames[order.method]}{delivery && <span>{delivery}</span>}</dd></div>
      <div><dt>Автомобиль</dt><dd>
        {vehicle ? <>{vehicle.make} {vehicle.model}{vehicle.year && `, ${vehicle.year}`}{vehicle.vin && <span>VIN {vehicle.vin}</span>}</> : "Не указан"}
      </dd></div>
      {order.note && <div className="shop-crm-full-field"><dt>Комментарий клиента</dt><dd>{order.note}</dd></div>}
    </dl>
    <h3>Состав заказа</h3>
    <ol className="shop-crm-order-items">
      {order.items.map(item => <li key={item.id}>
        <strong>{item.name}</strong>
        <span>{item.brand} · {item.article} · {item.supplier}</span>
        <span>{shopFitLabels[item.compatibility]} · {item.deliveryDays === 0 ? "В наличии" : `Поставка за ${item.deliveryDays} дн.`}</span>
        <span>{item.quantity} шт. × {rubles.format(item.unitPrice)} <b>{rubles.format(item.quantity * item.unitPrice)}</b></span>
      </li>)}
    </ol>
    <p className="shop-crm-order-total"><span>Зафиксировано при оформлении</span><strong>{rubles.format(order.total)}</strong></p>
    <form className="shop-crm-form" onSubmit={save} key={order.revision}>
      <fieldset disabled={pending || stale}>
        <label>Статус заказа<select name="status" defaultValue={order.status}>
          {availableStatuses.map(status => <option key={status} value={status}>{shopStatuses[status]}</option>)}
        </select></label>
        <label>Комментарий для клиента о применимости и заказе
          <textarea name="managerNote" rows={3} defaultValue={order.managerNote} maxLength={1000} />
        </label>
        <button className="crm-button crm-button--primary" type="submit" disabled={pending || stale}>
          {pending ? "Сохраняем…" : "Сохранить заказ"}
        </button>
      </fieldset>
    </form>
    {error && <p className="journal-error" role="alert">{error}</p>}
    {stale && <button className="crm-button crm-button--plain" type="button" onClick={onRefresh}>Загрузить актуальную версию</button>}
    <h3>История обработки</h3>
    <ol className="shop-crm-history">
      {[...order.history].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((entry, index) =>
        <li key={`${entry.at}:${index}`}>
          <strong>{shopStatuses[entry.status]}</strong><time dateTime={entry.at}>{date(entry.at)} МСК</time>
          {entry.note && <p>{entry.note}</p>}
        </li>
      )}
    </ol>
  </article>;
}

function OrdersQueue() {
  const [filter, setFilter] = useState<ShopStatus | "">("");
  const [orders, setOrders] = useState<ShopOrder[]>();
  const [selected, setSelected] = useState<ShopOrder>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const query = filter ? `?status=${filter}` : "";
    setBusy(true);
    setError("");
    void api<ShopOrder[]>(`shop/work/orders${query}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setOrders(result);
      setSelected(current => current && (result.find(order => order.id === current.id) ?? current));
    }, problem => {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Не удалось загрузить заказы.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [filter, revision]);

  function refresh() {
    setNotice("");
    setRevision(current => current + 1);
  }

  function save(order: ShopOrder) {
    setOrders(current => current?.flatMap(item =>
      item.id === order.id ? (!filter || order.status === filter ? [order] : []) : [item]));
    setNotice(`Заказ №${order.id} сохранён.`);
    setSelected(order);
  }

  return <>
    <div className="shop-crm-toolbar">
      <label>Статус заказа<select value={filter} onChange={event => {
        setFilter(event.currentTarget.value as ShopStatus | "");
        setOrders(undefined);
        setSelected(undefined);
        setNotice("");
      }}>
        <option value="">Все статусы</option>
        {statuses.map(status => <option key={status} value={status}>{shopStatuses[status]}</option>)}
      </select></label>
      <button className="crm-button crm-button--plain" type="button" onClick={refresh} disabled={busy}>Обновить список</button>
    </div>
    {busy && <p className="shop-crm-feedback" role="status">Загружаем заказы…</p>}
    {error && <p className="journal-error" role="alert">{error}</p>}
    {notice && !selected && <p className="shop-crm-feedback" role="status">{notice}</p>}
    {orders && <div className="journal-panel">
        {orders.length ? <div className="journal-scroll" tabIndex={0} role="region" aria-label="Таблица заказов магазина">
          <table className="journal-table shop-crm-table">
            <thead><tr><th scope="col">Заказ</th><th scope="col">Клиент</th><th scope="col">Получение</th><th scope="col">Сумма</th><th scope="col">Статус</th></tr></thead>
            <tbody>{orders.map(order => <tr key={order.id} data-selected={order.id === selected?.id || undefined}
              onClick={event => openFromRow(event, () => { setSelected(order); setNotice(""); })}>
              <th scope="row">
                <button type="button" className="shop-crm-row-link" aria-haspopup="dialog" aria-label={`Открыть заказ №${order.id}`}>№{order.id}</button>
                <time className="journal-secondary" dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time>
              </th>
              <td>{order.name}<span className="journal-secondary">{order.phone}</span></td>
              <td>{methodNames[order.method]}</td>
              <td className="shop-crm-money">{rubles.format(order.total)}</td>
              <td><StatusPill status={order.status} /></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="journal-empty">Заказов с таким статусом пока нет.</p>}
    </div>}
    {selected && <ShopRecordDialog title={`Заказ №${selected.id}`} badge={<StatusPill status={selected.status} />} close={() => setSelected(undefined)}>
      {notice && <p className="shop-crm-feedback" role="status">{notice}</p>}
      <OrderDetail key={`${selected.id}:${selected.revision}`} order={selected} onSaved={save} onRefresh={() => {
        setFilter("");
        refresh();
      }} />
    </ShopRecordDialog>}
  </>;
}

export function PartsShopCrm({ viewer, section }: { viewer: Viewer | null; section: keyof typeof partsCrmPages }) {
  const allowed = hasCrmSection(viewer, shopCrmSections[section]);
  return <section className="journal shop-crm" aria-labelledby="shop-crm-title">
    <header className="journal-title"><h1 id="shop-crm-title" tabIndex={-1}>{partsCrmPages[section].title}</h1></header>
    {!allowed ? <p>{viewer ? "Доступ к разделу отключён для вашей роли." : "Войдите под учётной записью сотрудника."}
      {!viewer && <> <Link to="/vhod/">Войти</Link></>}</p> :
      section === "orders" ? <OrdersQueue /> : <CatalogueAdmin key={section} section={section} />}
  </section>;
}

function writeRecord(resource: AdminSection | "offers", id: number | undefined, body: Record<string, unknown>) {
  return api<{ id: number }>(`shop/admin/${resource}${id === undefined ? "" : `/${id}`}`, {
    method: id === undefined ? "POST" : "PATCH", headers: json, body: JSON.stringify(body)
  });
}

function AdminForm({ action, save, onSaved, children }: {
  action: string;
  save: (fields: FormData) => Promise<{ id: number }>;
  onSaved: (id: number) => void;
  children: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    setSaved(false);
    try {
      const result = await save(fields);
      onSaved(result.id);
      setSaved(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить изменения.");
    } finally {
      setPending(false);
    }
  }

  return <form className="shop-crm-form" onSubmit={submit}>
    <fieldset disabled={pending}>
      {children}
      <button className="crm-button crm-button--primary" type="submit" disabled={pending}>
        {pending ? "Сохраняем…" : action}
      </button>
    </fieldset>
    {error && <p className="journal-error" role="alert">{error}</p>}
    {saved && <p className="shop-crm-success" role="status">Сохранено.</p>}
  </form>;
}

function CatalogueAdmin({ section }: { section: AdminSection }) {
  const [data, setData] = useState<ShopAdmin>();
  const [load, setLoad] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState({ search: "", category: "", page: 1 });

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError("");
    const query = section === "parts"
      ? new URLSearchParams({ section, q: filters.search, category: filters.category, page: String(filters.page) })
      : new URLSearchParams({ section });
    const timer = window.setTimeout(() => {
      void api<ShopAdmin>(`shop/admin?${query}`, { signal: controller.signal }).then(result => {
        if (!controller.signal.aborted) setData(result);
      }, problem => {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Не удалось загрузить каталог.");
      }).finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    }, filters.search ? 150 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [filters, load, section]);

  function saved() {
    setNotice("Изменения сохранены.");
    setLoad(current => current + 1);
  }

  return <>
    <div className="shop-crm-toolbar">
      <button className="crm-button crm-button--plain" type="button" disabled={busy} onClick={() => {
        setNotice("");
        setLoad(current => current + 1);
      }}>Обновить данные</button>
    </div>
    {busy && <p className="shop-crm-feedback" role="status">Загружаем каталог…</p>}
    {error && <p className="journal-error" role="alert">{error}</p>}
    {notice && <p className="shop-crm-feedback" role="status">{notice}</p>}
    {data && (section === "parts" ? <ProductAdmin data={data} filters={filters} setFilters={setFilters}
      busy={busy} revision={load} onSaved={saved} /> :
      <ReferenceAdmin key={section} section={section} data={data} onSaved={saved} />)}
  </>;
}

function Activity({ active }: { active: boolean }) {
  return <span className="shop-crm-activity" data-active={active}>{active ? "Включено" : "Отключено"}</span>;
}

function PartOrigin({ original }: { original: boolean }) {
  return <span className="shop-crm-origin" data-original={original}>{original ? "Оригинал" : "Аналог"}</span>;
}

const makeFit = (): ShopFit => ({ make: shopMakes[0], model: "", fromYear: null, toYear: null, note: "" });

function PartForm({ part, brands, onSaved }: { part?: ShopPart; brands: ShopBrand[]; onSaved: (id: number) => void }) {
  const [fits, setFits] = useState<ShopFit[]>(() => part?.fits ?? []);

  function updateFit(index: number, edited: Partial<ShopFit>) {
    setFits(current => current.map((fit, position) => position === index ? { ...fit, ...edited } : fit));
  }

  return <AdminForm action={part ? "Сохранить запчасть" : "Добавить запчасть"} onSaved={onSaved} save={fields =>
    writeRecord("parts", part?.id, {
      name: fields.get("name"), article: fields.get("article"), brandId: Number(fields.get("brandId")),
      category: fields.get("category"), description: fields.get("description"), photoSet: fields.get("photoSet"),
      active: fields.has("active"), fits
    })
  }>
    <div className="shop-crm-form-row">
      <label>Название<input name="name" required maxLength={140} defaultValue={part?.name} /></label>
      <label>Артикул<input name="article" required maxLength={60} defaultValue={part?.article} /></label>
      <label>Бренд<select name="brandId" required defaultValue={part?.brand.id ?? ""}>
        <option value="" disabled>Выберите бренд</option>
        {brands.map(brand => <option value={brand.id} key={brand.id} disabled={!brand.active && brand.id !== part?.brand.id}>
          {brand.name} · {brand.original ? "оригинал" : "аналог"}{!brand.active ? " · отключён" : ""}
        </option>)}
      </select></label>
      <label>Категория<select name="category" required defaultValue={part?.category ?? ""}>
        <option value="" disabled>Выберите категорию</option>
        {categories.map(category => <option key={category} value={category}>{shopCategories[category]}</option>)}
      </select></label>
      <label>Серия фотографий<select name="photoSet" defaultValue={part?.photoSet ?? ""}>
        <option value="">По типу детали</option>
        {Object.entries(shopPhotoSets).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <label>Описание<textarea name="description" rows={3} maxLength={1500} defaultValue={part?.description} /></label>
    <label className="shop-crm-checkbox"><input name="active" type="checkbox" defaultChecked={part?.active ?? true} />Активна в каталоге</label>
    <div className="shop-crm-fit">
      <div className="shop-crm-subheading">
        <h3>Применимость</h3>
        <button className="crm-button crm-button--plain" type="button" disabled={fits.length >= 50}
          onClick={() => setFits(current => [...current, makeFit()])}>Добавить автомобиль</button>
      </div>
      {fits.length === 0 && <p className="shop-crm-muted">Применимость уточнит приёмщик.</p>}
      {fits.map((fit, index) => <div className="shop-crm-fit-row" key={index}>
        <div className="shop-crm-form-row">
          <label>Марка<select value={fit.make} onChange={event => updateFit(index, { make: event.currentTarget.value as ShopFit["make"] })}>
            {shopMakes.map(make => <option key={make}>{make}</option>)}
          </select></label>
          <label>Модель<input required maxLength={70} value={fit.model} onChange={event => updateFit(index, { model: event.currentTarget.value })} /></label>
          <label>Год с<input type="number" min={firstCarYear} max={fit.toYear ?? lastCarYear} value={fit.fromYear ?? ""}
            onChange={event => updateFit(index, { fromYear: event.currentTarget.value === "" ? null : Number(event.currentTarget.value) })} /></label>
          <label>Год по<input type="number" min={fit.fromYear ?? firstCarYear} max={lastCarYear} value={fit.toYear ?? ""}
            onChange={event => updateFit(index, { toYear: event.currentTarget.value === "" ? null : Number(event.currentTarget.value) })} /></label>
        </div>
        <label>Основание применимости<input value={fit.note} maxLength={300} onChange={event => updateFit(index, { note: event.currentTarget.value })} /></label>
        <button className="crm-button crm-button--plain" type="button"
          onClick={() => setFits(current => current.filter((_, position) => position !== index))}>Убрать применимость</button>
      </div>)}
    </div>
  </AdminForm>;
}

function OfferForm({ offer, partId, suppliers, onSaved }: {
  offer?: ShopOffer; partId: number; suppliers: ShopSupplier[]; onSaved: (id: number) => void;
}) {
  return <AdminForm action={offer ? "Сохранить предложение" : "Добавить предложение"} onSaved={onSaved} save={fields =>
    writeRecord("offers", offer?.id, {
      partId, supplierId: Number(fields.get("supplierId")), price: Number(fields.get("price")), compareAtPrice: fields.get("compareAtPrice") || null,
      stock: Number(fields.get("stock")), deliveryDays: Number(fields.get("deliveryDays")), active: fields.has("active")
    })
  }>
    <div className="shop-crm-form-row">
      <label>Поставщик<select name="supplierId" required defaultValue={offer?.supplier.id ?? ""}>
        <option value="" disabled>Выберите поставщика</option>
        {suppliers.map(supplier => <option value={supplier.id} key={supplier.id} disabled={!supplier.active && supplier.id !== offer?.supplier.id}>
          {supplier.name}{!supplier.active ? " · отключён" : ""}
        </option>)}
      </select></label>
      <label>Цена за штуку, ₽<input name="price" type="number" min=".01" max={1_000_000} step=".01" required defaultValue={offer?.price} /></label>
      <label>Старая цена, ₽<input name="compareAtPrice" type="number" min=".01" max={1_000_000} step=".01" defaultValue={offer?.compareAtPrice ?? ""} /></label>
      <label>Остаток, шт.<input name="stock" type="number" min="0" max={2_147_483_647} step="1" required defaultValue={offer?.stock ?? 0} /></label>
      <label>Срок поставки, дней<input name="deliveryDays" type="number" min="0" max={365} step="1" required defaultValue={offer?.deliveryDays ?? 0} /></label>
    </div>
    <label className="shop-crm-checkbox"><input name="active" type="checkbox" defaultChecked={offer?.active ?? true} />Активно в каталоге</label>
  </AdminForm>;
}

function OfferAdmin({ part, suppliers, onSaved }: { part: ShopPart; suppliers: ShopSupplier[]; onSaved: () => void }) {
  const [editor, setEditor] = useState<Editor>();
  const selected = part.offers.find(offer => offer.id === editor);
  return <section className="shop-crm-offers" aria-label="Предложения поставщиков">
    <div className="shop-crm-subheading">
      <h3>Предложения</h3>
      <button className="crm-button crm-button--plain" type="button" onClick={() => setEditor("new")}>Добавить предложение</button>
    </div>
    {part.offers.length ? <ul className="shop-crm-offer-list">
      {part.offers.map(offer => <li key={offer.id}>
        <button type="button" className="shop-crm-row-link" aria-pressed={selected?.id === offer.id}
          onClick={() => setEditor(offer.id)}>{offer.supplier.name}</button>
        <span>{offer.compareAtPrice !== null && <><del>{rubles.format(offer.compareAtPrice)}</del>{" "}</>}
          {rubles.format(offer.price)} · остаток {offer.stock} шт. · {offer.deliveryDays} дн.</span>
        <Activity active={offer.active} />
      </li>)}
    </ul> : <p className="shop-crm-muted">Предложений пока нет.</p>}
    {(editor === "new" || selected) && <div className="shop-crm-offer-editor">
      <div className="shop-crm-subheading">
        <h4>{selected ? `Предложение · ${selected.supplier.name}` : "Новое предложение"}</h4>
        <button type="button" className="crm-button crm-button--plain" onClick={() => setEditor(undefined)}>Закрыть форму</button>
      </div>
      <OfferForm key={editor} offer={selected} partId={part.id} suppliers={suppliers} onSaved={id => {
        setEditor(id);
        onSaved();
      }} />
    </div>}
  </section>;
}

function EstimatePriceForm({ part, onSaved }: { part: ShopPart; onSaved: () => void }) {
  const price = part.estimatePrice;
  return <section className="shop-crm-record-section" aria-labelledby="estimate-price-title">
    <h3 id="estimate-price-title">Цена для смет</h3>
    <AdminForm action={price ? "Сохранить цену для смет" : "Добавить в прайс для смет"} onSaved={onSaved}
      save={async fields => {
        await api(`shop/admin/parts/${part.id}/estimate-price`, {
          method: "PATCH", headers: json,
          body: JSON.stringify({ name: fields.get("name"), price: fields.get("price"), active: fields.has("active") })
        });
        return { id: part.id };
      }}>
      <div className="shop-crm-form-row">
        <label>Название в смете<input name="name" maxLength={120} required defaultValue={(price?.name ?? part.name).slice(0, 120)} /></label>
        <label>Цена для смет, ₽<input name="price" type="number" min=".01" max={1_000_000} step=".01"
          required defaultValue={price?.price ?? ""} /></label>
      </div>
      <label className="shop-crm-checkbox"><input name="active" type="checkbox" defaultChecked={price?.active ?? true} />Доступна при составлении смет</label>
    </AdminForm>
  </section>;
}

type ProductFilters = { search: string; category: string; page: number };

function ProductAdmin({ data, filters, setFilters, busy, revision, onSaved }: {
  data: ShopAdmin; filters: ProductFilters; setFilters: (filters: ProductFilters) => void;
  busy: boolean; revision: number; onSaved: () => void;
}) {
  const [editor, setEditor] = useState<Editor>();
  const [record, setRecord] = useState<ShopPart>();
  const [recordError, setRecordError] = useState("");
  const selected = record?.id === editor ? record : data.parts.find(part => part.id === editor);
  const pageCount = Math.max(1, Math.ceil(data.total / shopAdminPageSize));
  useEffect(() => {
    setRecordError("");
    if (typeof editor !== "number") return;
    const controller = new AbortController();
    void api<ShopPart>(`shop/admin/parts/${editor}`, { signal: controller.signal }).then(part => {
      if (!controller.signal.aborted) setRecord(part);
    }, problem => {
      if (!controller.signal.aborted) setRecordError(problem instanceof Error ? problem.message : "Не удалось загрузить деталь.");
    });
    return () => controller.abort();
  }, [editor, revision]);

  return <>
    <div className="shop-crm-toolbar">
      <label className="shop-crm-search">Поиск по названию, артикулу или бренду
        <input type="search" value={filters.search} maxLength={100}
          onChange={event => setFilters({ ...filters, search: event.currentTarget.value, page: 1 })} />
      </label>
      <label>Категория<select value={filters.category}
        onChange={event => setFilters({ ...filters, category: event.currentTarget.value, page: 1 })}>
        <option value="">Все категории</option>
        {categories.map(item => <option key={item} value={item}>{shopCategories[item]}</option>)}
      </select></label>
      <button type="button" className="crm-button" aria-haspopup="dialog" onClick={() => setEditor("new")} disabled={!data.brands.some(brand => brand.active)}>
        Добавить запчасть
      </button>
    </div>
    {!data.brands.some(brand => brand.active) && <p className="shop-crm-feedback">Чтобы добавить запчасть, сначала включите бренд в справочнике.</p>}
    <div className="journal-panel" aria-busy={busy}>
        {data.parts.length ? <div className="journal-scroll" tabIndex={0} role="region" aria-label="Таблица запчастей">
          <table className="journal-table shop-crm-table">
            <thead><tr><th scope="col">Запчасть</th><th scope="col">Категория</th><th scope="col">Предложения</th><th scope="col">Цена для смет</th><th scope="col">Статус</th></tr></thead>
            <tbody>{data.parts.map(part => <tr key={part.id} data-selected={part.id === editor || undefined}
              onClick={event => openFromRow(event, () => setEditor(part.id))}>
              <th scope="row">
                <button className="shop-crm-row-link" type="button" aria-haspopup="dialog">{part.name}</button>
                <span className="journal-secondary">{part.brand.name} · {part.article}{part.demo ? " · Учебный артикул" : ""}</span>
              </th>
              <td>{shopCategories[part.category]}<span className="journal-secondary"><PartOrigin original={part.origin === "ORIGINAL"} /></span></td>
              <td>{part.offers.length}</td>
              <td>{part.estimatePrice ? <>{rubles.format(part.estimatePrice.price)}{!part.estimatePrice.active && <span className="journal-secondary">Отключена</span>}</> : "—"}</td>
              <td><Activity active={part.active} /></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="journal-empty">Запчасти по этим условиям не найдены.</p>}
    </div>
    {pageCount > 1 && <nav className="shop-crm-toolbar" aria-label="Страницы каталога CRM">
      <button className="crm-button crm-button--plain" type="button" disabled={busy || data.page <= 1}
        onClick={() => setFilters({ ...filters, page: data.page - 1 })}>Назад</button>
      <span>Страница {data.page} из {pageCount} · {data.total} позиций</span>
      <button className="crm-button crm-button--plain" type="button" disabled={busy || data.page >= pageCount}
        onClick={() => setFilters({ ...filters, page: data.page + 1 })}>Дальше</button>
    </nav>}
    {editor !== undefined && <ShopRecordDialog title={selected?.name ?? (editor === "new" ? "Новая запчасть" : "Карточка запчасти")}
      badge={selected && <PartOrigin original={selected.origin === "ORIGINAL"} />} close={() => setEditor(undefined)}>
        {editor === "new" || selected ? <PartForm key={editor} part={selected} brands={data.brands} onSaved={id => {
          setEditor(id);
          onSaved();
        }} /> : !recordError && <p role="status">Загружаем данные запчасти…</p>}
        {recordError && <p className="journal-error" role="alert">{recordError}</p>}
        {selected && <>
          <EstimatePriceForm part={selected} onSaved={onSaved} />
          <OfferAdmin key={selected.id} part={selected} suppliers={data.suppliers} onSaved={onSaved} />
        </>}
      </ShopRecordDialog>}
  </>;
}

const directoryTitle: Record<Directory, { create: string; draft: string }> = {
  brands: { create: "Добавить бренд", draft: "Новый бренд" },
  suppliers: { create: "Добавить поставщика", draft: "Новый поставщик" },
  places: { create: "Добавить пункт выдачи", draft: "Новый пункт выдачи" }
};
type DirectoryEntry = ShopBrand | ShopSupplier | ShopPickup;

function SupplierFields({ supplier }: { supplier?: ShopSupplier }) {
  return <>
    <div className="shop-crm-form-row">
      <label>Контакт поставщика<input name="contact" maxLength={180} defaultValue={supplier?.contact ?? ""} /></label>
      <label>Директор<input name="director" maxLength={150} defaultValue={supplier?.director ?? ""} /></label>
      <label>ИНН<input name="taxId" inputMode="numeric" pattern="[0-9]{10}([0-9]{2})?" maxLength={12} defaultValue={supplier?.taxId ?? ""} /></label>
      <label>Номер договора<input name="contractNumber" maxLength={120} defaultValue={supplier?.contractNumber ?? ""} /></label>
      <label>Начало договора<input name="contractStart" type="date" defaultValue={supplier?.contractStart ?? ""} /></label>
      <label>Окончание договора<input name="contractEnd" type="date" defaultValue={supplier?.contractEnd ?? ""} /></label>
    </div>
    <label>Адрес поставщика<textarea name="address" rows={2} maxLength={300} defaultValue={supplier?.address ?? ""} /></label>
  </>;
}

function ReferenceAdmin({ section, data, onSaved }: { section: Directory; data: ShopAdmin; onSaved: () => void }) {
  const [editor, setEditor] = useState<Editor>();
  const entries: DirectoryEntry[] = section === "brands" ? data.brands : section === "suppliers" ? data.suppliers : data.pickupPoints;
  const current = entries.find(entry => entry.id === editor);
  const original = current && "original" in current && current.original;
  const { create, draft } = directoryTitle[section];

  return <>
    <div className="shop-crm-toolbar">
      <button type="button" className="crm-button" aria-haspopup="dialog" onClick={() => setEditor("new")}>{create}</button>
    </div>
    <div className="journal-panel">
        {entries.length ? <div className="journal-scroll" tabIndex={0} role="region" aria-label={directories[section]}>
          <table className="journal-table shop-crm-table shop-crm-directory">
            <thead><tr><th scope="col">Название</th>{section === "brands" && <th scope="col">Тип</th>}
              {section === "suppliers" && <th scope="col">Договор</th>}<th scope="col">Статус</th></tr></thead>
            <tbody>{entries.map(entry => <tr key={entry.id} data-selected={entry.id === editor || undefined}
              onClick={event => openFromRow(event, () => setEditor(entry.id))}>
              <th scope="row">
                <button className="shop-crm-row-link" type="button" aria-haspopup="dialog">{entry.name}</button>
                {"contact" in entry && entry.contact && <span className="journal-secondary">{entry.contact}</span>}
                {"address" in entry && entry.address && <span className="journal-secondary">{entry.address}</span>}
              </th>
              {"original" in entry && <td><PartOrigin original={entry.original} /></td>}
              {"contractNumber" in entry && <td>{entry.contractNumber || "—"}</td>}
              <td><Activity active={entry.active} /></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="journal-empty">Справочник пока пуст.</p>}
    </div>
    {editor !== undefined && <ShopRecordDialog title={current?.name ?? draft}
      badge={current && "original" in current && <PartOrigin original={current.original} />} close={() => setEditor(undefined)}>
        {original ? <p>Бренд оригинальных деталей для каталога.</p> : editor === "new" || current ? <AdminForm key={editor} action={current ? "Сохранить" : create} onSaved={id => {
          setEditor(id);
          onSaved();
        }} save={fields => writeRecord(section, current?.id, {
          name: fields.get("name"), active: fields.has("active"),
          ...(section === "suppliers" ? Object.fromEntries(
            ["contact", "director", "taxId", "contractNumber", "contractStart", "contractEnd", "address"].map(field => [field, fields.get(field)])
          ) : {}),
          ...(section === "places" ? { address: fields.get("address") } : {})
        })}>
          <label>Название<input name="name" required maxLength={section === "brands" ? 100 : 120} defaultValue={current?.name} /></label>
          {section === "suppliers" && <SupplierFields supplier={current && "contact" in current ? current : undefined} />}
          {section === "places" && <label>Адрес
            <textarea name="address" rows={2} maxLength={300} required defaultValue={current && "address" in current ? current.address ?? "" : ""} />
          </label>}
          <label className="shop-crm-checkbox"><input name="active" type="checkbox" defaultChecked={current?.active ?? true} />Включено</label>
        </AdminForm> : <p role="status">Загружаем запись…</p>}
      </ShopRecordDialog>}
  </>;
}
