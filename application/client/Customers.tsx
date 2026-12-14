import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { hasCrmSection } from "../shared/crm-access";
import type { GarageCustomer, GarageVehicle } from "../shared/garage";
import { shopStatuses } from "../shared/parts-shop";
import { stages, type CustomerCard, type CustomerDirectoryDetail, type CustomerDirectoryPage, type DirectoryVehicle, type VehicleCard, type VehicleHistory, type Viewer } from "../shared/services";
import { api } from "./api";
import { GarageVehicles } from "./GarageVehicles";
import { rubles } from "./money";
import "./customers-crm.css";

const json = { "Content-Type": "application/json" };
const odometer = new Intl.NumberFormat("ru-RU");
const crmDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });

export function carName(vehicle: VehicleCard) {
  return `${vehicle.make} ${vehicle.model}${vehicle.plate ? ` · ${vehicle.plate}` : ""}`;
}

function CustomerForm({ customer, onSave }: { customer?: CustomerCard; onSave: (card: CustomerCard) => void }) {
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setStatus("");
    try {
      const result = await api<CustomerCard>(customer ? `customers/${customer.id}` : "customers", {
        method: customer ? "PATCH" : "POST", headers: json,
        body: JSON.stringify(Object.fromEntries(new FormData(form)))
      });
      onSave(result);
      if (!customer) form.reset();
      setStatus(customer ? "Карточка сохранена." : "Карточка добавлена.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось сохранить карточку.");
    } finally {
      setPending(false);
    }
  }

  return <form className="card-form" onSubmit={submit}>
    <label>Имя клиента<input name="name" defaultValue={customer?.name} required maxLength={70} /></label>
    <label>Телефон<input name="phone" type="tel" defaultValue={customer?.phone ?? ""} required maxLength={24} /></label>
    <button className="btn btn-primary" disabled={pending}>{customer ? "Сохранить контакты" : "Добавить клиента"}</button>
    <p className="feedback" role="status">{status}</p>
  </form>;
}

function VehicleForm({ customerId, vehicle, onSave }: { customerId: number; vehicle?: VehicleCard; onSave: (car: VehicleCard) => void }) {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setPending(true);
    setStatus("");
    try {
      const car = await api<VehicleCard>(vehicle ? `vehicles/${vehicle.id}` : `customers/${customerId}/vehicles`, {
        method: vehicle ? "PATCH" : "POST", headers: json,
        body: JSON.stringify({ ...fields, mileage: fields.mileage === "" ? null : Number(fields.mileage) })
      });
      onSave(car);
      if (!vehicle) form.reset();
      setStatus(vehicle ? "Автомобиль обновлён." : "Автомобиль добавлен.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось сохранить автомобиль.");
    } finally {
      setPending(false);
    }
  }

  return <form className="card-form" onSubmit={submit}>
    <label>Марка<input name="make" defaultValue={vehicle?.make} required maxLength={36} /></label>
    <label>Модель<input name="model" defaultValue={vehicle?.model} required maxLength={36} /></label>
    <label>Госномер<input name="plate" defaultValue={vehicle?.plate ?? ""} maxLength={22} /></label>
    <label>VIN<input name="vin" defaultValue={vehicle?.vin ?? ""} minLength={17} maxLength={17} /></label>
    <label>Пробег, км<input name="mileage" type="number" min={0} max={9_999_999} defaultValue={vehicle?.mileage ?? ""} /></label>
    <button className="btn btn-primary" disabled={pending}>{vehicle ? "Сохранить автомобиль" : "Добавить автомобиль"}</button>
    <p className="feedback" role="status">{status}</p>
  </form>;
}

function CustomerPanel({ customer, viewer, onChange, vehicleStats }: {
  customer: CustomerCard; viewer: Viewer; onChange: (card: CustomerCard) => void; vehicleStats?: DirectoryVehicle[];
}) {
  function saveCar(car: VehicleCard) {
    const vehicles = customer.vehicles.some(vehicle => vehicle.id === car.id)
      ? customer.vehicles.map(vehicle => vehicle.id === car.id ? car : vehicle)
      : [...customer.vehicles, car];
    onChange({ ...customer, vehicles });
  }

  return <div className="customer-panel">
    <CustomerForm customer={customer} onSave={onChange} />
    <h3>Автомобили</h3>
    {!customer.vehicles.length && <p>Автомобилей пока нет.</p>}
    {customer.vehicles.map(vehicle => {
      const stats = vehicleStats?.find(item => item.id === vehicle.id);
      return <details className="vehicle-card" key={vehicle.id}>
      <summary>{carName(vehicle)}{stats && <span className="customers-crm-vehicle-count">Заявки {stats.bookingCount}</span>}</summary>
      <p>{vehicle.vin ? `VIN ${vehicle.vin}` : "VIN не указан"} · {vehicle.mileage !== null ? `${odometer.format(vehicle.mileage)} км` : "Пробег не указан"}</p>
      <div className="card-actions">
        <Link className="btn btn-ghost" to={`/istoriya/${vehicle.id}/`}>История обслуживания</Link>
        {viewer.role === "CLIENT" && <Link className="btn btn-primary" to={`/zapis/?vehicle=${vehicle.id}`}>Записать автомобиль</Link>}
        {hasCrmSection(viewer, "manualBooking") && <Link className="btn btn-primary" to={`/ruchnaya-zapis/?customer=${customer.id}&vehicle=${vehicle.id}`}>Записать автомобиль</Link>}
      </div>
      <VehicleForm customerId={customer.id} vehicle={vehicle} onSave={saveCar} />
    </details>;
    })}
    <details className="vehicle-card">
      <summary>Добавить автомобиль</summary>
      <p className="muted">Укажите госномер или VIN.</p>
      <VehicleForm customerId={customer.id} onSave={saveCar} />
    </details>
  </div>;
}

export function Garage({ viewer }: { viewer: Viewer | null }) {
  const [customer, setCustomer] = useState<GarageCustomer>();
  const [error, setError] = useState("");
  const allowed = viewer?.role === "CLIENT";
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    api<GarageCustomer>("customers/me", { signal: controller.signal }).then(setCustomer)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [allowed]);
  function saveVehicle(vehicle: GarageVehicle) {
    setCustomer(current => {
      if (!current) return current;
      const vehicles = current.vehicles.some(car => car.id === vehicle.id)
        ? current.vehicles.map(car => car.id === vehicle.id ? vehicle : car)
        : [...current.vehicles, vehicle];
      return { ...current, vehicles };
    });
  }
  return <section className="page info garage-vehicles-page"><h1>Мой гараж</h1>
    {!allowed && <p><Link to="/vhod/?next=%2Fgarazh%2F">Войдите</Link> как клиент, чтобы открыть гараж.</p>}
    {allowed && !customer && !error && <p>Загрузка карточки…</p>}
    <p className="feedback" role="status">{error}</p>
    {allowed && customer && <>
      <GarageVehicles customerId={customer.id} vehicles={customer.vehicles} onSaved={saveVehicle} />
      <details className="garage-profile"><summary>Контакты клиента</summary>
        <CustomerForm customer={customer} onSave={({ name, phone }) => setCustomer(current => current ? { ...current, name, phone } : current)} />
      </details>
    </>}
  </section>;
}

function CustomerModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);
  function dismiss() {
    dialog.current?.close();
    onClose();
  }
  return <dialog className="customers-crm-dialog" ref={dialog} onCancel={event => { event.preventDefault(); dismiss(); }} aria-labelledby="customers-crm-dialog-title">
    <header className="customers-crm-dialog-header">
      <h2 id="customers-crm-dialog-title">{title}</h2>
      <button type="button" className="crm-button crm-button--plain" autoFocus onClick={dismiss}>Закрыть</button>
    </header>
    <div className="customers-crm-dialog-body">{children}</div>
  </dialog>;
}

function CustomerLedger({ customer }: { customer: CustomerDirectoryDetail }) {
  const [vehicle, setVehicle] = useState("");
  const bookings = customer.bookings.filter(booking => !vehicle || (vehicle === "unassigned" ? booking.vehicleId === null : String(booking.vehicleId) === vehicle));
  return <>
    <section className="customers-crm-record-section" aria-labelledby="customers-crm-bookings-title">
      <h3 id="customers-crm-bookings-title">Заявки на обслуживание</h3>
      <label className="customers-crm-field">Автомобиль<select value={vehicle} onChange={event => setVehicle(event.currentTarget.value)}>
        <option value="">Все автомобили · {customer.bookingCount}</option>
        {customer.vehicles.map(car => <option key={car.id} value={car.id}>{carName(car)} · {car.bookingCount}</option>)}
        {customer.bookings.some(booking => booking.vehicleId === null) && <option value="unassigned">Без привязки к автомобилю</option>}
      </select></label>
      {bookings.length ? <div className="customers-crm-table-scroll">
        <table className="customers-crm-table">
          <caption className="customers-crm-sr-only">Заявки клиента</caption>
          <thead><tr><th scope="col">Номер</th><th scope="col">Дата и время</th><th scope="col">Автомобиль</th><th scope="col">Работы</th><th scope="col">Статус</th></tr></thead>
          <tbody>{bookings.map(booking => <tr key={booking.id}>
            <th scope="row"><Link to={`/zhurnal/#booking-${booking.id}`}>№{booking.id}</Link></th>
            <td>{booking.day.split("-").reverse().join(".")} · {booking.time}</td><td>{booking.car}</td>
            <td>{booking.serviceName}</td><td>{booking.cancelled ? "Отменена" : stages[booking.stage]}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>По выбранному автомобилю заявок пока нет.</p>}
    </section>
    <section className="customers-crm-record-section" aria-labelledby="customers-crm-orders-title">
      <h3 id="customers-crm-orders-title">Заказы запчастей · {customer.shopOrders.length}</h3>
      {!customer.shopOrders.length && <p>В карточке пока нет связанных заказов запчастей.</p>}
      <div className="customers-crm-orders">
        {customer.shopOrders.map(order => <details key={order.id} className="customers-crm-order">
          <summary>№{order.id} · <time dateTime={order.createdAt}>{crmDate.format(new Date(order.createdAt))}</time> · {shopStatuses[order.status]} · {rubles.format(order.total)}</summary>
          <div className="customers-crm-order-detail">
            <p>{order.method === "PICKUP" ? "Самовывоз" : "Доставка"}{order.managerNote && ` · ${order.managerNote}`}</p>
            <ul className="customers-crm-order-items">{order.items.map(item => <li key={item.id}>
              <strong>{item.name}</strong><span>{item.article} · {item.quantity} шт. × {rubles.format(item.unitPrice)}</span>
            </li>)}</ul>
            <h4>История статусов</h4>
            {order.history.length ? <ol className="customers-crm-order-history">{order.history.map((entry, index) => <li key={index}>
              <time dateTime={entry.at}>{crmDate.format(new Date(entry.at))}</time><strong>{shopStatuses[entry.status]}</strong>
              {entry.note && <p>{entry.note}</p>}
            </li>)}</ol> : <p>Изменений статуса нет.</p>}
          </div>
        </details>)}
      </div>
    </section>
  </>;
}

export function CustomersDirectory({ viewer }: { viewer: Viewer | null }) {
  const [params, setParams] = useSearchParams();
  const rawTarget = params.get("customer") ?? "";
  const target = /^\d+$/.test(rawTarget) && Number(rawTarget) <= 2_147_483_647 ? Number(rawTarget) || null : null;
  const allowed = hasCrmSection(viewer, "customers");
  const [term, setTerm] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [list, setList] = useState<CustomerDirectoryPage>();
  const [selected, setSelected] = useState<CustomerDirectoryDetail>();
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api<CustomerDirectoryPage>(`customers/directory?${new URLSearchParams({ q: term, page: String(pageNumber) })}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setList(result); })
      .catch(problem => { if (!controller.signal.aborted) setError(problem.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [allowed, term, pageNumber, revision]);

  useEffect(() => {
    if (!allowed || target === null) return;
    const controller = new AbortController();
    setDetailError("");
    api<CustomerDirectoryDetail>(`customers/${target}/directory`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setSelected(result); })
      .catch(problem => { if (!controller.signal.aborted) setDetailError(problem.message); });
    return () => controller.abort();
  }, [allowed, target, revision]);

  function openCard(id: number) {
    const next = new URLSearchParams(params);
    next.set("customer", String(id));
    setParams(next);
    setCreating(false);
  }

  function closeModal() {
    setCreating(false);
    setSelected(undefined);
    setDetailError("");
    if (target === null) return;
    const next = new URLSearchParams(params);
    next.delete("customer");
    setParams(next, { replace: true });
  }

  const card = selected?.id === target ? selected : undefined;
  const totalPages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;
  const reload = () => setRevision(current => current + 1);

  return <section className="journal customers-crm" aria-labelledby="customers-crm-title">
    <header className="journal-title"><h1 id="customers-crm-title">Клиенты</h1></header>
    {!allowed && <p>Справочник доступен администратору и приёмщику.</p>}
    {allowed && viewer && <>
      <div className="customers-crm-toolbar">
        <form onSubmit={event => {
          event.preventDefault();
          setPageNumber(1);
          setTerm(String(new FormData(event.currentTarget).get("q") ?? "").trim());
        }}>
          <label className="customers-crm-field">Поиск клиента или автомобиля<input name="q" type="search" maxLength={70}
            placeholder="Имя, телефон, марка, модель, госномер или VIN" /></label>
          <button className="crm-button crm-button--plain">Найти</button>
        </form>
        <button className="crm-button crm-button--primary" type="button" onClick={() => setCreating(true)}>Новый клиент</button>
        <a className="crm-button crm-button--plain" href="/api/customers/export.xlsx" download>Скачать список XLSX</a>
        {hasCrmSection(viewer, "import") && <Link className="crm-button crm-button--plain" to="/import/">Импорт из XLSX</Link>}
      </div>
      {error && <p className="journal-error" role="alert">{error}</p>}
      {loading && <p className="customers-crm-feedback" role="status">Загружаем клиентов…</p>}
      {list && <>
        <p className="customers-crm-feedback">Найдено клиентов: {odometer.format(list.total)}</p>
        {list.customers.length === 0 ? <p>Карточки не найдены.</p> : <div className="customers-crm-table-scroll" aria-busy={loading}>
          <table className="customers-crm-table customers-crm-directory-table">
            <caption className="customers-crm-sr-only">Справочник клиентов и автомобилей</caption>
            <thead><tr><th scope="col">Код</th><th scope="col">Клиент</th><th scope="col">Телефон</th>
              <th scope="col">Автомобили</th><th scope="col">Заявки всего</th><th scope="col">Карточка</th></tr></thead>
            <tbody>{list.customers.map(item => <tr key={item.id}>
              <td>{item.id}</td>
              <th scope="row"><button className="customers-crm-name" type="button" aria-haspopup="dialog" onClick={() => openCard(item.id)}>{item.name}</button></th>
              <td>{item.phone ? <a href={`tel:${item.phone}`}>{item.phone}</a> : "—"}</td>
              <td>{item.vehicles.length ? <ul className="customers-crm-car-list">
                {item.vehicles.slice(0, 2).map(car => <li key={car.id}>{carName(car)} <span>{car.bookingCount}</span></li>)}
                {item.vehicles.length > 2 && <li>Ещё {item.vehicles.length - 2}</li>}
              </ul> : "—"}</td>
              <td className="customers-crm-number">{item.bookingCount}</td>
              <td><button className="crm-button crm-button--plain" type="button" aria-haspopup="dialog" aria-label={`Открыть карточку клиента ${item.name}`} onClick={() => openCard(item.id)}>Открыть</button></td>
            </tr>)}</tbody>
          </table>
        </div>}
        {totalPages > 1 && <nav className="customers-crm-pagination" aria-label="Страницы списка клиентов">
          <button className="crm-button crm-button--plain" type="button" disabled={loading || list.page <= 1} onClick={() => setPageNumber(list.page - 1)}>Назад</button>
          <span>Страница {list.page} из {totalPages}</span>
          <button className="crm-button crm-button--plain" type="button" disabled={loading || list.page >= totalPages} onClick={() => setPageNumber(list.page + 1)}>Дальше</button>
        </nav>}
      </>}
      {(creating || target !== null) && <CustomerModal title={creating ? "Новый клиент" : card?.name ?? "Карточка клиента"} onClose={closeModal}>
        {creating ? <CustomerForm onSave={added => { reload(); openCard(added.id); }} /> : <>
          {detailError && <p className="journal-error" role="alert">{detailError}</p>}
          {!card && !detailError && <p role="status">Загружаем карточку…</p>}
          {card && <>
            <div className="customers-crm-card-overview">
              <dl><div><dt>Код клиента</dt><dd>{card.id}</dd></div><div><dt>Автомобили</dt><dd>{card.vehicles.length}</dd></div><div><dt>Заявки всего</dt><dd>{card.bookingCount}</dd></div></dl>
              <a className="crm-button crm-button--plain" href={`/api/customers/${card.id}/export.xlsx`} download>Скачать карточку XLSX</a>
            </div>
            <details className="customers-crm-profile">
              <summary>Контакты и автомобили</summary>
              <CustomerPanel key={card.id} customer={card} viewer={viewer} onChange={reload} vehicleStats={card.vehicles} />
            </details>
            <CustomerLedger key={card.id} customer={card} />
          </>}
        </>}
      </CustomerModal>}
    </>}
  </section>;
}

export function ServiceHistory() {
  const { id } = useParams();
  const [history, setHistory] = useState<VehicleHistory>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id || !/^\d+$/.test(id)) return;
    const controller = new AbortController();
    api<VehicleHistory>(`vehicles/${id}/history`, { signal: controller.signal }).then(setHistory)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [id]);
  return <section className="page info"><h1>История обслуживания</h1>
    {error && <p className="feedback" role="status">{error}</p>}
    {!history && !error && <p>Загрузка истории…</p>}
    {history && <>
      <h2>{carName(history.vehicle)}</h2>
      {!history.visits.length && <p>По этому автомобилю ещё нет закрытых заявок.</p>}
      {history.visits.map(visit => <article className="request" key={visit.id}>
        <div><h3>{visit.day.split("-").reverse().join(".")} · {visit.serviceName}</h3>
          {visit.works.length > 0 && <ul className="fulfillment-list">{visit.works.map(work => <li key={work}>{work}</li>)}</ul>}
        </div>
        <Link className="btn btn-ghost" to={`/zakaz-naryad/${visit.id}/`}>Заказ-наряд №{visit.id}</Link>
      </article>)}
    </>}
  </section>;
}

export function CustomerPicker({ initial, selected, onPick, canOpenDirectory }: {
  initial: string | null; selected?: CustomerCard; onPick: (customer: CustomerCard | undefined) => void; canOpenDirectory: boolean;
}) {
  const searchField = useRef<HTMLInputElement>(null);
  const [customers, setCustomers] = useState<CustomerCard[]>([]);
  const [status, setStatus] = useState("");
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const rows = await api<CustomerCard[]>("customers", { signal: controller.signal });
        if (initial && /^\d+$/.test(initial)) {
          const card = rows.find(customer => String(customer.id) === initial)
            ?? await api<CustomerCard>(`customers/${initial}`, { signal: controller.signal });
          onPick(card);
          if (!rows.some(item => item.id === card.id)) rows.unshift(card);
        }
        setCustomers(rows);
      } catch (error) {
        if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : "Не удалось загрузить клиентов.");
      }
    }
    void load();
    return () => controller.abort();
  }, [initial, onPick]);

  async function search() {
    const field = searchField.current;
    if (!field) return;
    setSearching(true);
    setStatus("");
    try {
      const matches = await api<CustomerCard[]>(`customers?q=${encodeURIComponent(field.value)}`);
      setCustomers(matches);
      if (!matches.length) setStatus("Карточки не найдены.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось найти клиента.");
    } finally {
      setSearching(false);
    }
  }

  const options = selected && !customers.some(item => item.id === selected.id) ? [selected, ...customers] : customers;
  return <fieldset className="manual-customer"><legend>Карточка клиента</legend>
    <div className="assignment-form">
      <label>Поиск клиента<input ref={searchField} type="search" maxLength={70} onKeyDown={event => {
        if (event.key === "Enter") { event.preventDefault(); void search(); }
      }} /></label>
      <button className="btn btn-ghost" type="button" disabled={searching} onClick={() => void search()}>Найти</button>
    </div>
    <label>Клиент<select required value={selected?.id ?? ""} onChange={event => onPick(options.find(card => card.id === Number(event.target.value)))}>
      <option value="" disabled>Выберите клиента</option>
      {options.map(card => <option key={card.id} value={card.id}>{card.name} · {card.phone ?? "без телефона"}</option>)}
    </select></label>
    <p className="feedback" role="status">{status}</p>
    {canOpenDirectory && (!selected || !selected.phone || selected.vehicles.length === 0) &&
      <Link to={selected ? `/klienty/?customer=${selected.id}` : "/klienty/"}>Открыть справочник клиентов</Link>}
  </fieldset>;
}
