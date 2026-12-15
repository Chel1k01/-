import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  shopCategories, shopFit, shopFitLabels, shopMakes, shopPageSize, shopStatuses, shopVehicleVariants,
  type SavedShopVehicle, type ShopCatalog, type ShopMake, type ShopOffer, type ShopOrder, type ShopPart,
  type ShopPartDetails, type ShopVehicle, type ShopVinLookup
} from "../shared/parts-shop";
import type { Viewer } from "../shared/services";
import { api, ApiError } from "./api";
import { rubles } from "./money";
import { ProductPhotos } from "./ProductPhotos";
import { pagesDemo } from "./pages-mode";
import "./parts-shop.css";

export const partsShopPath = "/avtozapchasti/";
const cartStorage = "autocontour.shop-cart.v1";
const attemptStorage = "autocontour.shop-checkout-attempt.v1";
const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Moscow" });
const methods = { PICKUP: "Самовывоз", DELIVERY: "Доставка" } as const;
const promotionGroups = [
  ["", "Все акции"],
  ["filters", "Фильтры для ТО"],
  ["brakes", "Тормоза"],
  ["suspension", "Подвеска"],
  ["electrical", "Электрика"],
  ["ignition", "Зажигание"],
] as const;
type CartItem = { offerId: number; quantity: number };
type CheckoutAttempt = { key: string; owner: number | null; cart: string };
type ChosenCar = ShopVehicle & { id?: number; vinSource?: ShopVinLookup["source"] };

const vinSourceLabel: Record<ShopVinLookup["source"], string> = {
  garage: "Автомобиль из вашего гаража", "type-approval": "Автомобиль распознан по заводской маркировке",
  vpic: "Автомобиль распознан по данным NHTSA"
};

function shopLink(values: Record<string, string | number> = {}) {
  const params = new URLSearchParams(Object.entries(values).map(([key, value]) => [key, String(value)]));
  return partsShopPath + (params.size ? "?" + params : "");
}

function CatalogBack({ to = partsShopPath }: { to?: string }) {
  return <Link className="shop-secondary shop-back" to={to}>
    <span aria-hidden="true">←</span>К каталогу
  </Link>;
}

function readCart(): CartItem[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(cartStorage) ?? "[]");
    if (!Array.isArray(stored)) return [];
    const lines = new Map<number, CartItem>();
    for (const item of stored) {
      if (Number.isInteger(item?.offerId) && item.offerId > 0 && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 99) {
        lines.set(item.offerId, { offerId: item.offerId, quantity: item.quantity });
      }
    }
    return [...lines.values()].slice(0, 20);
  } catch { return []; }
}

function readAttempt(): CheckoutAttempt | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(attemptStorage) ?? "null");
    return value && typeof value.key === "string" && typeof value.cart === "string" ? value : null;
  } catch { return null; }
}

function saveAttempt(attempt: CheckoutAttempt | null) {
  try {
    if (attempt) sessionStorage.setItem(attemptStorage, JSON.stringify(attempt));
    else sessionStorage.removeItem(attemptStorage);
  } catch { /* The current page can still retry with its in-memory key. */ }
}

function eta(days: number) {
  return days === 0 ? "Сегодня" : "От " + days + " дн.";
}

function carLabel(car: ShopVehicle) {
  return [car.make + " " + car.model, car.year, car.variant && shopVehicleVariants[car.variant], car.vin].filter(Boolean).join(" · ");
}

function errorMessage(problem: unknown) {
  return problem instanceof Error ? problem.message : "Не удалось выполнить запрос.";
}

function useShopQuery<T>(path: string | null, revision: number) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const request = new AbortController();
    void api<T>(path, { signal: request.signal }).then(data => {
      if (!request.signal.aborted) setResult({ path, data });
    }, problem => {
      if (!request.signal.aborted) setResult({ path, error: errorMessage(problem) });
    });
    return () => request.abort();
  }, [path, revision]);
  return {
    data: path && result?.path === path ? result.data : undefined,
    previous: result?.data,
    error: path && result?.path === path ? result.error : undefined
  };
}

function discounted(offer: ShopOffer) {
  return offer.compareAtPrice != null && offer.compareAtPrice > offer.price;
}

function discountLabel(offer: ShopOffer) {
  const old = offer.compareAtPrice ?? offer.price;
  const percent = Math.round((old - offer.price) * 100 / old);
  return percent > 0 ? "−" + percent + "%" : "Скидка";
}

function availableOffers(part: ShopPart, promo: boolean) {
  return part.offers.filter(offer => offer.stock > 0 && (!promo || discounted(offer)));
}

function forVehicle(part: ShopPart, car: ShopVehicle) {
  return part.fits.some(fit => fit.make === car.make && fit.model.toLowerCase() === car.model.trim().toLowerCase()) &&
    shopFit(part.fits, car) !== "MISMATCH";
}

function PartPrice({ offer, prefix = "" }: { offer: ShopOffer; prefix?: string }) {
  return <div className="shop-price-values">
    {discounted(offer) && <s aria-label="Прежняя цена">{rubles.format(offer.compareAtPrice!)}</s>}
    <strong>{prefix && <span>{prefix} </span>}{rubles.format(offer.price)}</strong>
  </div>;
}

function ProductCard({ part, offer, url, vehicle }: {
  part: ShopPart; offer?: ShopOffer; url: string; vehicle: ChosenCar | null;
}) {
  const [hovered, setHovered] = useState(false);
  const sale = offer && discounted(offer) ? discountLabel(offer) :
    part.offers.some(entry => entry.stock > 0 && discounted(entry)) ? "Есть скидка" : "";
  const fit = shopFit(part.fits, vehicle);
  return <li className="shop-part" data-promo={Boolean(sale)}
    onPointerEnter={event => { if (event.pointerType !== "touch") setHovered(true); }}
    onPointerLeave={() => setHovered(false)}>
    <div className="shop-part-visual">
      <ProductPhotos part={part} hovered={hovered} />
      {sale && <span className="shop-discount-mark">{sale}</span>}
    </div>
    <div className="shop-part-body">
      <p>{shopCategories[part.category]} · {part.article}</p>
      <h2><Link to={url}>{part.name}</Link></h2>
      <p>{part.brand.name}{part.demo ? " · Демо-артикул" : ""}</p>
      {vehicle && <span className="shop-fit" data-fit={fit}>{fit === "MATCH" && vehicle.vinSource ? "Совпадают модель и год" : shopFitLabels[fit]}</span>}
      <div className="shop-part-price">
        {offer ? <><PartPrice offer={offer} prefix="от" /><span>В наличии · поставка {eta(offer.deliveryDays).toLowerCase()}</span></> : <strong>Нет в наличии</strong>}
      </div>
      <Link className="shop-secondary" to={url}>Сравнить предложения</Link>
    </div>
  </li>;
}

function CarPicker({ catalog, cars, vehicle, onChoose, onSave, canSave, vinSearch }: {
  catalog: ShopCatalog; cars: SavedShopVehicle[]; vehicle: ChosenCar | null; onChoose: (car: ChosenCar | null) => void;
  onSave?: (car: ShopVehicle) => Promise<void>; canSave?: boolean; vinSearch?: boolean;
}) {
  const [make, setMake] = useState<ShopMake | "">("");
  const [vin, setVin] = useState("");
  const [vinStatus, setVinStatus] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const models = make ? catalog.models[make] : [];
  useEffect(() => () => lookup.current?.abort(), []);

  async function submitVin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookup.current) return;
    const request = new AbortController();
    lookup.current = request;
    setLookingUp(true);
    setVinStatus("");
    try {
      const { source, vehicle } = await api<ShopVinLookup>("shop/vehicles/vin", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vin }), signal: request.signal
      });
      if (!request.signal.aborted) onChoose({ ...vehicle, vin, vinSource: source });
    } catch (problem) {
      if (!request.signal.aborted) setVinStatus(errorMessage(problem));
    } finally {
      lookup.current = null;
      if (!request.signal.aborted) setLookingUp(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const model = String(fields.get("model") ?? "").trim();
    const year = String(fields.get("year") ?? "");
    if (!make || !model) { setStatus("Выберите марку и укажите модель."); return; }
    const manualVin = String(fields.get("vin") ?? "").trim().toUpperCase();
    const vehicle = { make, model, year: year ? Number(year) : null, vin: manualVin || null };
    setStatus("");
    if (onSave && canSave) {
      setSaving(true);
      try { await onSave(vehicle); setStatus("Автомобиль сохранён и выбран для подбора."); }
      catch (problem) { setStatus(errorMessage(problem)); }
      finally { setSaving(false); }
      return;
    }
    onChoose(vehicle);
  }
  return <div className="shop-vehicle-picker">
    {vehicle && <div className="shop-current-car"><strong>{carLabel(vehicle)}</strong>
      <button type="button" className="shop-minor" onClick={() => onChoose(null)}>Сбросить выбор</button></div>}
    {vehicle?.vinSource && <p className="shop-vin-note" role="status">{vinSourceLabel[vehicle.vinSource]}. {vehicle.variant
      ? "Детали отфильтрованы по модификации. Сверьте номер детали и дату выпуска перед заказом."
      : "В выдаче детали по модели и году. Перед заказом сверьте комплектацию."}</p>}
    {cars.length > 0 && <label>Автомобиль из гаража
      <select value={vehicle?.id ?? ""} onChange={event => onChoose(cars.find(car => car.id === Number(event.target.value)) ?? null)}>
        <option value="">Выберите автомобиль</option>{cars.map(car => <option key={car.id} value={car.id}>{carLabel(car)}</option>)}
      </select>
    </label>}
    {vinSearch && !pagesDemo && <>
      <form className="shop-vin-fields" onSubmit={submitVin}>
        <label>VIN автомобиля<input value={vin} onChange={event => {
          setVin(event.target.value.replace(/\s/g, "").toUpperCase());
          setVinStatus("");
        }} disabled={lookingUp} maxLength={17} required pattern="[A-HJ-NPR-Z0-9]{17}" placeholder="17 знаков"
          title="17 латинских букв и цифр без I, O и Q" autoComplete="off" spellCheck={false} autoCapitalize="characters" /></label>
        <button className="shop-primary" disabled={lookingUp}>{lookingUp ? "Определяем автомобиль…" : "Найти по VIN"}</button>
      </form>
      {vinStatus && <p role="alert" className="shop-feedback">{vinStatus}</p>}
      <p className="shop-vin-note">Или укажите марку, модель и год вручную.</p>
    </>}
    <form className="shop-car-fields" data-with-vin={!pagesDemo && !vinSearch || undefined} onSubmit={submit}>
      <label>Марка<select required value={make} onChange={event => setMake(event.target.value as ShopMake)}>
        <option value="">Выберите</option>{shopMakes.map(brand => <option key={brand}>{brand}</option>)}
      </select></label>
      <label>Модель<input name="model" list={canSave ? "shop-garage-models" : "shop-car-models"} required maxLength={70} placeholder="Например, Rio" key={make} /></label>
      <datalist id={canSave ? "shop-garage-models" : "shop-car-models"}>{models.map(model => <option key={model} value={model} />)}</datalist>
      <label>Год<input name="year" type="number" min="1980" max={new Date().getFullYear() + 1} placeholder="Например, 2020" /></label>
      {!pagesDemo && !vinSearch && <label>VIN <span>(если известен)</span><input name="vin" onChange={event => { event.target.value = event.target.value.toUpperCase(); }}
        maxLength={17} pattern="[A-HJ-NPR-Z0-9]{17}" placeholder="17 знаков" autoComplete="off" /></label>}
      <button className="shop-primary" disabled={saving}>{saving ? "Сохраняем…" : canSave ? "Сохранить автомобиль" : "Подобрать детали"}</button>
    </form>
    {status && <p role="status" className="shop-feedback">{status}</p>}
  </div>;
}

function PartDetails({ part, alternatives, vehicle, filters, onAdd }: {
  part: ShopPart; alternatives: ShopPart[]; vehicle: ChosenCar | null; filters: Record<string, string>;
  onAdd: (offer: ShopOffer, amount: number) => void;
}) {
  const [tab, setTab] = useState<"offers" | "analogs">("offers");
  const tabs = useRef<HTMLDivElement>(null);
  const compatibility = shopFit(part.fits, vehicle);
  const basePrice = Math.min(...availableOffers(part, false).map(offer => offer.price));
  const replacementOffers = alternatives.flatMap(alternative => {
    if (shopFit(alternative.fits, vehicle) === "MISMATCH") return [];
    const offer = availableOffers(alternative, false).reduce<ShopOffer | undefined>((cheapest, current) =>
      !cheapest || current.price < cheapest.price ? current : cheapest, undefined);
    return offer && offer.price < basePrice ? [{ alternative, offer }] : [];
  }).sort((first, second) => first.offer.price - second.offer.price);

  function selectTab(next: "offers" | "analogs") {
    setTab(next);
    tabs.current?.querySelector<HTMLButtonElement>(`#shop-tab-${next}`)?.focus();
  }

  return <div className="shop-part-details">
    <div className="shop-part-description">
      <ProductPhotos part={part} zones />
      <p>{part.brand.name} · {part.article} · {shopCategories[part.category]}</p>
      <h2>{part.name}</h2>
      {part.description && <p>{part.description}</p>}
      <p><strong className="shop-fit" data-fit={compatibility}>{compatibility === "MATCH" && vehicle?.vinSource ? "Совпадают модель и год · сверьте комплектацию" : shopFitLabels[compatibility]}</strong></p>
      {!vehicle && <p>Выберите автомобиль в каталоге, чтобы сверить модель и год.</p>}
      {!!part.fits.length && <ul className="shop-fit-list">{part.fits.map((fit, index) => <li key={index}>
        <strong>{fit.make} {fit.model}{fit.variant && <> {shopVehicleVariants[fit.variant]}</>}
          {fit.fromYear && fit.fromYear === fit.toYear ? " · " + fit.fromYear
            : fit.fromYear || fit.toYear ? " · " + (fit.fromYear ?? "—") + "–" + (fit.toYear ?? "—") : ""}</strong>
        {fit.note && <small>{fit.note}</small>}
      </li>)}</ul>}
      {part.demo && <p className="shop-demo-note">Демонстрационный артикул и данные о применимости.</p>}
    </div>
    <section className="shop-offers" aria-label="Варианты покупки">
      <div className="shop-detail-tabs" role="tablist" aria-label="Варианты покупки" ref={tabs} onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        selectTab(event.key === "Home" ? "offers" : event.key === "End" ? "analogs" : tab === "offers" ? "analogs" : "offers");
      }}>
        <button type="button" id="shop-tab-offers" role="tab" tabIndex={tab === "offers" ? 0 : -1}
          aria-selected={tab === "offers"} aria-controls="shop-offer-panel" onClick={() => setTab("offers")}>Предложения поставщиков</button>
        <button type="button" id="shop-tab-analogs" role="tab" tabIndex={tab === "analogs" ? 0 : -1}
          aria-selected={tab === "analogs"} aria-controls="shop-analog-panel" onClick={() => setTab("analogs")}>
          Аналоги {replacementOffers.length > 0 && <span>{replacementOffers.length}</span>}
        </button>
      </div>
      <div id="shop-offer-panel" role="tabpanel" aria-labelledby="shop-tab-offers" hidden={tab !== "offers"}>
      {part.offers.length === 0 && <p>Поставщики пока не добавили предложения.</p>}
      {part.offers.map(offer => <form className="shop-offer" key={offer.id} data-promo={discounted(offer)} onSubmit={event => {
        event.preventDefault();
        onAdd(offer, Number(new FormData(event.currentTarget).get("quantity")));
      }}>
        <div><h3>{offer.supplier.name}</h3><p>{offer.stock ? "В наличии " + offer.stock + " шт. · " + eta(offer.deliveryDays) : "Нет в наличии"}</p></div>
        <div className="shop-offer-price">{discounted(offer) && <span className="shop-discount-mark">{discountLabel(offer)}</span>}<PartPrice offer={offer} /></div>
        {!pagesDemo && <label>Количество<input name="quantity" type="number" min={1} max={Math.min(offer.stock, 99)} defaultValue={1} required disabled={!offer.stock || compatibility === "MISMATCH"} /></label>}
        {!pagesDemo && <button className="shop-primary" disabled={!offer.stock || compatibility === "MISMATCH"}>В корзину</button>}
      </form>)}
      </div>
      <div id="shop-analog-panel" role="tabpanel" aria-labelledby="shop-tab-analogs" hidden={tab !== "analogs"}>
        {replacementOffers.length > 0 ? <>
          {replacementOffers.some(({ alternative }) => alternative.demo) && <p className="shop-demo-note">Учебные аналоги. Применимость проверяется по автомобилю.</p>}
          <ul className="shop-analogs">{replacementOffers.map(({ alternative, offer }) =>
            <li key={alternative.id} className="shop-analog">
              <div>
                <h3><Link to={shopLink({ ...filters, part: alternative.id })}>{alternative.name}</Link></h3>
                <p>{alternative.brand.name} · {alternative.article}</p>
                <p>{offer.supplier.name} · {eta(offer.deliveryDays)}</p>
              </div>
              <div className="shop-offer-price">
                <PartPrice offer={offer} />
                {Number.isFinite(basePrice) && <small className="shop-saving">Дешевле на {rubles.format(basePrice - offer.price)}</small>}
              </div>
              {!pagesDemo && <button type="button" className="shop-primary" onClick={() => onAdd(offer, 1)}>В корзину</button>}
            </li>)}</ul>
        </> : <p>Доступных аналогов для этого подбора пока нет.</p>}
      </div>
    </section>
  </div>;
}

export function PartsShop({ viewer }: { viewer: Viewer | null }) {
  const [params, setParams] = useSearchParams();
  const { hash, key } = useLocation();
  const [vehicle, setVehicle] = useState<ChosenCar | null>(null);
  const [cars, setCars] = useState<SavedShopVehicle[]>([]);
  const [orders, setOrders] = useState<ShopOrder[]>();
  const [ordersError, setOrdersError] = useState("");
  const [cart, setCart] = useState<CartItem[]>(readCart);
  const [message, setMessage] = useState("");
  const [cartNotice, setCartNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<keyof typeof methods>("PICKUP");
  const checkoutAttempt = useRef<CheckoutAttempt | null>(null);
  const submitting = useRef(false);
  const cartVersion = JSON.stringify([...cart].sort((a, b) => a.offerId - b.offerId).map(item => [item.offerId, item.quantity]));
  const owner = viewer?.id ?? null;
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState(params.get("q") ?? "");
  const category = params.get("category") ?? "";
  const brand = params.get("brand") ?? "";
  const sort = params.get("sort") ?? "";
  const compatibleOnly = params.get("fit") === "yes";
  const vinOnly = params.get("fit") === "vin";
  const myCars = params.get("fit") === "my";
  const promotionOnly = params.get("promo") === "yes";
  const view = params.get("view") ?? "catalog";
  const id = Number(params.get("part")) || 0;
  const canOrder = !pagesDemo && (!viewer || viewer.role === "CLIENT");
  const savedSelection = cars.length ? cars : vehicle ? [vehicle] : [];
  const listShown = view === "catalog" && !id;
  const detailShown = view === "catalog" && id !== 0;
  const cartShown = view === "cart" || view === "checkout";
  const selectedCars = myCars ? savedSelection : (compatibleOnly || vinOnly) && vehicle ? [vehicle] : [];
  const catalogParams = new URLSearchParams();
  for (const key of ["q", "category", "brand", "sort", "promo", "page", "fit"]) {
    const value = params.get(key);
    if (value) catalogParams.set(key, value);
  }
  if (selectedCars.length) catalogParams.set("vehicles", JSON.stringify(selectedCars.map(({ make, model, year, variant }) => ({ make, model, year, variant }))));
  const listing = useShopQuery<ShopCatalog>(listShown ? `shop/catalog?${catalogParams}`
    : view === "garage" || cartShown ? "shop/catalog?view=metadata" : null, reload);
  const detail = useShopQuery<ShopPartDetails>(detailShown ? `shop/catalog/parts/${id}` : null, reload);
  const cartOffers = cart.map(item => item.offerId).sort((a, b) => a - b).join(",");
  const cartResult = useShopQuery<ShopPart[]>(cartShown && cartOffers ? `shop/catalog/cart?offers=${cartOffers}` : null, reload);
  const catalog = listing.data ?? listing.previous;
  const catalogReady = listing.data !== undefined;
  const offerIndex = new Map((cartResult.data ?? []).flatMap(part => part.offers.map(offer => [offer.id, { offer, part }] as const)));
  const lines = cart.map(item => ({ ...item, entry: offerIndex.get(item.offerId) }));
  const total = lines.reduce((value, item) => value + (item.entry?.offer.price ?? 0) * item.quantity, 0);
  const needsFitCheck = lines.some(line => line.entry && shopFit(line.entry.part.fits, vehicle) === "CHECK");
  const hasMismatch = lines.some(line => line.entry && shopFit(line.entry.part.fits, vehicle) === "MISMATCH");
  const unavailable = lines.some(line => !line.entry || line.entry.offer.stock < line.quantity);

  useEffect(() => {
    if (!canOrder) return;
    const request = new AbortController();
    const load = () => api<ShopOrder[]>("shop/orders", { signal: request.signal }).then(data => { setOrders(data); setOrdersError(""); })
      .catch(problem => { if (!request.signal.aborted) setOrdersError(errorMessage(problem)); });
    void load();
    const timer = view === "orders" ? window.setInterval(load, 15_000) : undefined;
    return () => { request.abort(); if (timer !== undefined) clearInterval(timer); };
  }, [canOrder, viewer?.id, view]);

  useEffect(() => {
    setCars([]);
    if (viewer?.role !== "CLIENT") return;
    const request = new AbortController();
    api<SavedShopVehicle[]>("shop/vehicles", { signal: request.signal }).then(setCars)
      .catch(() => { if (!request.signal.aborted) setMessage("Не удалось загрузить автомобили из гаража."); });
    return () => request.abort();
  }, [viewer?.id, viewer?.role]);

  useEffect(() => {
    if (!pagesDemo) {
      try { localStorage.setItem(cartStorage, JSON.stringify(cart)); } catch { /* Browsing can continue with the current cart. */ }
    }
  }, [cart]);

  useEffect(() => {
    if (!canOrder || (view !== "cart" && view !== "checkout")) return;
    const attempt = checkoutAttempt.current ?? readAttempt();
    if (!attempt || attempt.owner !== owner || attempt.cart !== cartVersion) return;
    const request = new AbortController();
    checkoutAttempt.current = attempt;
    api<{ order: ShopOrder | null }>(`shop/orders/attempt/${encodeURIComponent(attempt.key)}`, { signal: request.signal })
      .then(({ order }) => {
        if (!order || request.signal.aborted || submitting.current || checkoutAttempt.current?.key !== attempt.key) return;
        checkoutAttempt.current = null;
        saveAttempt(null);
        setCart([]);
        setOrders(rows => [order, ...(rows ?? []).filter(row => row.id !== order.id)]);
        setReload(value => value + 1);
        setParams({ view: "orders", order: String(order.id) });
      })
      .catch(() => { /* A checkout retry uses the same key if the status lookup is unavailable. */ });
    return () => request.abort();
  }, [canOrder, cartVersion, owner, setParams, view]);

  useEffect(() => {
    setQuery(params.get("q") ?? "");
  }, [params]);

  useEffect(() => {
    setMessage("");
    setCartNotice(false);
  }, [view, id, key]);

  useEffect(() => {
    if (!hash || !catalogReady) return;
    const focus = document.getElementById(hash.slice(1));
    if (focus instanceof HTMLDetailsElement) focus.open = true;
    focus?.scrollIntoView({ block: "start" });
  }, [hash, key, catalogReady]);

  function updateFilters(key: string, value: string) {
    // History updates before React commits the next render. Preserve the latest filter change.
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    setParams(next, { preventScrollReset: true });
  }

  function chooseMyCars() {
    if (cars.length === 1) choose(cars[0]);
    updateFilters("fit", "my");
    if (!savedSelection.length) {
      const picker = document.getElementById("podbor");
      if (picker instanceof HTMLDetailsElement) picker.open = true;
      picker?.scrollIntoView({ block: "nearest" });
      picker?.querySelector("select")?.focus({ preventScroll: true });
    }
  }

  function choose(car: ChosenCar | null) {
    setVehicle(car);
    if (!car) updateFilters("fit", "");
  }

  async function saveCar(car: ShopVehicle) {
    const saved = await api<SavedShopVehicle>("shop/vehicles", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(car)
    });
    setCars(current => [...current.filter(existing => existing.id !== saved.id), saved]);
    choose(saved);
  }

  function addToCart(offer: ShopOffer, quantity: number) {
    setCartNotice(false);
    const previous = cart.find(item => item.offerId === offer.id);
    const amount = (previous?.quantity ?? 0) + quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || amount > offer.stock || amount > 99) {
      setMessage("Запрошенного количества нет в наличии.");
    } else if (!previous && cart.length >= 20) {
      setMessage("В одной корзине можно оформить до 20 позиций.");
    } else {
      setCart(items => [...items.filter(item => item.offerId !== offer.id), { offerId: offer.id, quantity: amount }]);
      setMessage("Позиция добавлена.");
      setCartNotice(true);
    }
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || unavailable || hasMismatch || !canOrder || !cart.length) return;
    submitting.current = true;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    const saved = checkoutAttempt.current ?? readAttempt();
    const attempt = saved?.owner === owner && saved.cart === cartVersion ? saved : { key: crypto.randomUUID(), owner, cart: cartVersion };
    checkoutAttempt.current = attempt;
    saveAttempt(attempt);
    try {
      const order = await api<ShopOrder>("shop/orders", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          key: attempt.key, name: fields.get("name"), phone: fields.get("phone"), method,
          pickupId: method === "PICKUP" ? Number(fields.get("pickupId")) : undefined,
          address: fields.get("address") || undefined, note: fields.get("note"),
          vehicleId: vehicle?.id, vehicle: vehicle?.id ? undefined : vehicle,
          acknowledgeFit: fields.has("confirmFit"),
          items: lines.map(line => ({ offerId: line.offerId, quantity: line.quantity, expectedPrice: line.entry?.offer.price }))
        })
      });
      checkoutAttempt.current = null;
      saveAttempt(null);
      setCart([]);
      setOrders(rows => [order, ...(rows ?? []).filter(row => row.id !== order.id)]);
      setReload(value => value + 1);
      setParams({ view: "orders", order: String(order.id) });
    } catch (problem) {
      if (problem instanceof ApiError && [400, 401, 403, 409, 422].includes(problem.status)) {
        checkoutAttempt.current = null;
        saveAttempt(null);
      }
      setMessage(errorMessage(problem));
      setReload(value => value + 1);
    } finally { submitting.current = false; setBusy(false); }
  }

  const totalParts = listing.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalParts / shopPageSize));
  const page = listing.data?.page ?? 1;
  const start = (page - 1) * shopPageSize;
  const currentPage = listing.data?.parts ?? [];
  const listParams = new URLSearchParams(params);
  listParams.delete("part");
  function promotionLink(group: string) {
    const next = new URLSearchParams(listParams);
    if (group) next.set("category", group);
    else next.delete("category");
    next.set("promo", "yes");
    next.delete("page");
    return shopLink(Object.fromEntries(next));
  }
  function pageLink(index: number) {
    return shopLink({ ...Object.fromEntries(listParams), page: index }) + "#shop-results";
  }
  const requestedOrder = orders?.find(order => String(order.id) === params.get("order"));
  const catalogError = listing.error || detail.error || cartResult.error;
  const loadingCatalog = !catalogError && (listShown && !catalogReady || detailShown && !detail.data
    || view === "garage" && !catalogReady || cartShown && (!catalogReady || !!cartOffers && !cartResult.data));

  return <section className="garage-shell shop-page" aria-labelledby="shop-title"
    data-loading-catalog={view === "catalog" && loadingCatalog || undefined}>
    <header className="shop-head"><div><h1 id="shop-title">Автозапчасти</h1><p>Каталог для Hyundai и Kia</p></div>
      {view !== "catalog" && <CatalogBack />}
    </header>
    {message && <p className="shop-feedback" role="status">{message}
      {cartNotice && <> <Link to={shopLink({ view: "cart" })}>Открыть корзину</Link></>}
    </p>}
    {catalogError && <p className="shop-feedback" role="alert">{catalogError} <button type="button" className="shop-minor" onClick={() => setReload(value => value + 1)}>Повторить</button></p>}
    {loadingCatalog && <p role="status">Загружаем каталог…</p>}
    {detailShown && <>
      <CatalogBack to={shopLink(Object.fromEntries(listParams))} />
      {detail.data && <PartDetails key={id} part={detail.data.part} alternatives={detail.data.alternatives} vehicle={vehicle}
        filters={Object.fromEntries(listParams)} onAdd={addToCart} />}
    </>}
    {catalog && listShown && <>
      {!pagesDemo && <nav className="shop-promotions" aria-labelledby="shop-promotions-title">
        <h2 id="shop-promotions-title">Акции на запчасти</h2>
        <ul>{promotionGroups.map(([group, label]) => <li key={group}>
          <Link className="shop-secondary" to={promotionLink(group)} preventScrollReset
            aria-current={promotionOnly && category === group ? "true" : undefined}>{label}</Link>
        </li>)}</ul>
      </nav>}
      <details className="shop-vehicle-box" id="podbor" open={hash === "#podbor" || vinOnly || undefined}>
        <summary>{vehicle ? "Подбор для " + vehicle.make + " " + vehicle.model : pagesDemo ? "Подобрать по автомобилю" : "Подобрать по автомобилю или VIN"}</summary>
        <CarPicker catalog={catalog} cars={cars} vehicle={vehicle} vinSearch onChoose={car => {
          choose(car);
          if (car?.vinSource) setParams({ fit: "vin" }, { preventScrollReset: true });
          else if (car) updateFilters("fit", myCars ? "my" : "yes");
        }} />
      </details>
      <form className="shop-search" onSubmit={event => {
        event.preventDefault();
        if (query.trim()) updateFilters("q", query.trim());
      }}>
        <label>Артикул или название<input value={query} onChange={event => setQuery(event.target.value)} type="search"
          maxLength={100} required placeholder="Например, 26300-35505 или масляный фильтр" /></label>
        <button className="shop-primary">Найти</button>
      </form>
      <div className="shop-filters" role="group" aria-label="Фильтры каталога">
        <label>Категория<select value={category} onChange={event => updateFilters("category", event.target.value)}>
          <option value="">Все категории</option>{Object.entries(shopCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Бренд детали<select value={brand} onChange={event => updateFilters("brand", event.target.value)}>
          <option value="">Все бренды</option>{catalog.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
        </select></label>
        <label>Сортировка<select value={sort} onChange={event => updateFilters("sort", event.target.value)}>
          <option value="">Ассортимент</option><option value="name">По названию</option><option value="price">По цене</option><option value="delivery">По сроку</option>
        </select></label>
        <label>Применимость<select value={myCars ? "my" : vinOnly ? "vin" : compatibleOnly && vehicle ? "yes" : ""}
          onChange={event => event.target.value === "my" ? chooseMyCars() : updateFilters("fit", event.target.value)}>
          <option value="">Для всех авто</option><option value="my">Для моих авто</option>
          {vehicle && <option value="yes">Подходящие или на проверку</option>}
          {(vinOnly || vehicle?.vinSource) && <option value="vin">По VIN</option>}
        </select></label>
        <label className="shop-check"><input type="checkbox" checked={promotionOnly}
          onChange={event => updateFilters("promo", event.target.checked ? "yes" : "")} />Только акции</label>
        {params.size > 0 && <Link to={partsShopPath} className="shop-minor">Сбросить фильтры</Link>}
      </div>
      {catalogReady && (totalParts ? <section id="shop-results" className="shop-results" aria-label="Результаты подбора">
        <p className="shop-results-count">Деталей: {totalParts}. Показаны {start + 1}–{start + currentPage.length}.</p>
        <ul className="shop-parts" aria-label="Детали">{currentPage.map(item => <ProductCard key={item.id} part={item}
          offer={availableOffers(item, promotionOnly)[0]} vehicle={myCars ? savedSelection.find(car => forVehicle(item, car)) ?? null : vehicle}
          url={shopLink({ ...Object.fromEntries(listParams), part: item.id })} />)}</ul>
        {pageCount > 1 && <nav className="shop-pages" aria-label="Страницы каталога">
          {page > 1 && <Link className="shop-secondary" to={pageLink(page - 1)}>Назад</Link>}
          <span>Страница {page} из {pageCount}</span>
          {page < pageCount && <Link className="shop-secondary" to={pageLink(page + 1)}>Дальше</Link>}
        </nav>}
      </section> : <p className="shop-empty">{vinOnly && !vehicle ? "Введите VIN, чтобы подобрать детали для автомобиля." : myCars && !savedSelection.length
        ? "Выберите автомобиль Hyundai или Kia, чтобы увидеть детали для него."
        : "Деталей по этим условиям пока нет. Измените поиск или параметры автомобиля."}</p>)}
    </>}
    {catalog && view === "garage" && <div className="shop-panel">
      <h2>Мой гараж</h2>
      {viewer?.role === "CLIENT" ? <p>Сохраните автомобиль для подбора запчастей или откройте <Link to="/garazh/">автомобили из заявок на сервис</Link>.</p> :
        <p>Можно подобрать деталь по параметрам. Для сохранения автомобиля <Link to={"/vhod/?" + new URLSearchParams({ next: shopLink({ view: "garage" }) })}>войдите как клиент</Link>.</p>}
      <CarPicker catalog={catalog} cars={cars} vehicle={vehicle} onChoose={choose} onSave={saveCar} canSave={viewer?.role === "CLIENT"} />
      {vehicle && <Link className="shop-secondary" to={shopLink({ fit: "yes" })}>Показать детали</Link>}
    </div>}
    {catalog && cartShown && !loadingCatalog && !catalogError && <div className="shop-cart-layout">
      <section className="shop-panel" aria-label="Состав заказа">
        <h2>{view === "cart" ? "Корзина" : "Состав заказа"}</h2>
        {!lines.length && <p>Корзина пуста. <Link to={partsShopPath}>Перейти в каталог</Link></p>}
        {lines.length > 0 && <ul className="shop-cart-lines">{lines.map(line => <li key={line.offerId}>
          <div><strong>{line.entry?.part.name ?? "Предложение недоступно"}</strong>
            {line.entry && <p>{line.entry.part.article} · {line.entry.offer.supplier.name} · {rubles.format(line.entry.offer.price)} / шт.</p>}
            {line.entry && !!vehicle && <small>{shopFitLabels[shopFit(line.entry.part.fits, vehicle)]}</small>}
            {line.entry && line.entry.offer.stock < line.quantity && <small>Доступно {line.entry.offer.stock} шт.</small>}</div>
          <label>Количество<input type="number" aria-label={"Количество " + (line.entry?.part.name ?? "позиции")} min={1} max={Math.min(99, line.entry?.offer.stock ?? 99)}
            value={line.quantity} disabled={busy} onChange={event => {
              const next = Number(event.target.value);
              if (Number.isInteger(next) && next > 0 && next <= 99) setCart(items => items.map(item => item.offerId === line.offerId ? { ...item, quantity: next } : item));
            }} /></label>
          <button className="shop-minor" type="button" disabled={busy} onClick={() => setCart(items => items.filter(item => item.offerId !== line.offerId))}>Удалить</button>
        </li>)}</ul>}
        {hasMismatch && <p className="shop-feedback" role="alert">В корзине есть несовместимая деталь. Проверьте выбранный автомобиль или удалите позицию.</p>}
        {unavailable && <p className="shop-feedback" role="alert">Проверьте остатки и количество в корзине.</p>}
        {lines.length > 0 && <p className="shop-total">Детали <strong>{rubles.format(total)}</strong></p>}
        {view === "cart" && lines.length > 0 && canOrder && !unavailable && !hasMismatch &&
          <Link className="shop-primary" to={shopLink({ view: "checkout" })}>К оформлению</Link>}
      </section>
      {view === "checkout" && lines.length > 0 && <section className="shop-panel" aria-labelledby="shop-checkout-title">
        <h2 id="shop-checkout-title">Оформление</h2>
        {!canOrder ? <p>Для покупки используйте роль клиента.</p> :
          <form className="shop-checkout" onSubmit={checkout}>
            <fieldset disabled={busy}>
              <label>Имя<input name="name" required maxLength={70} defaultValue={viewer?.name} autoComplete="name" /></label>
              <label>Телефон<input name="phone" type="tel" maxLength={24} required autoComplete="tel" /></label>
              <label>Способ получения<select value={method} onChange={event => setMethod(event.target.value as keyof typeof methods)}>
                <option value="PICKUP">Самовывоз</option><option value="DELIVERY">Доставка</option>
              </select></label>
              {method === "PICKUP" ? <label>Пункт выдачи<select name="pickupId" required defaultValue="">
                <option disabled value="">Выберите пункт</option>{catalog.pickupPoints.map(point => <option value={point.id} key={point.id}>{point.name} · {point.address}</option>)}
              </select></label> : <label>Адрес доставки<input name="address" required maxLength={300} autoComplete="street-address" /></label>}
              <p>{method === "DELIVERY" ? "Срок и стоимость доставки подтвердит менеджер." : "Время выдачи подтвердит менеджер."}</p>
              {!!vehicle && <p>Автомобиль: <strong>{carLabel(vehicle)}</strong></p>}
              <label>Комментарий<textarea name="note" maxLength={500} rows={3} /></label>
              {needsFitCheck && <label className="shop-check"><input type="checkbox" name="confirmFit" required />Подтверждаю оформление с проверкой применимости менеджером</label>}
              <label className="shop-check"><input type="checkbox" required />Подтверждаю состав заказа и способ получения</label>
              <button className="shop-primary" disabled={unavailable || hasMismatch}>{busy ? "Оформляем…" : "Подтвердить заказ"}</button>
              <Link className="shop-minor" to="/politika-konfidencialnosti/">Как используются данные</Link>
            </fieldset>
          </form>}
      </section>}
    </div>}
    {view === "orders" && <section className="shop-panel" aria-label="Заказы запчастей">
      <h2>Мои заказы</h2>
      {!canOrder ? <p>История покупок доступна в роли клиента.</p> : <>
        {!viewer && <p>Показаны заказы этого браузера. <Link to={"/vhod/?" + new URLSearchParams({ next: shopLink({ view: "orders" }) })}>Войдите</Link>, чтобы привязать их к аккаунту.</p>}
        {ordersError && <p role="alert" className="shop-feedback">{ordersError}</p>}
        {!orders && !ordersError && <p role="status">Загружаем заказы…</p>}
        {orders?.length === 0 && <p>Здесь появятся оформленные заказы.</p>}
        <div className="shop-orders">{orders?.map(order => <details key={order.id} name="shop-order" open={requestedOrder?.id === order.id || undefined}>
          <summary><strong>№{order.id}</strong><span>{dateFormat.format(new Date(order.createdAt))}</span><span>{shopStatuses[order.status]}</span><strong>{rubles.format(order.total)}</strong></summary>
          <p>{methods[order.method]} · {order.pickup ?? order.address}</p>
          {order.vehicle && <p>{carLabel(order.vehicle)}</p>}
          {order.managerNote && <p className="shop-feedback">Менеджер: {order.managerNote}</p>}
          <ul>{order.items.map(item => <li key={item.id}><strong>{item.name}</strong> · {item.article} · {item.supplier} · {item.quantity} шт. × {rubles.format(item.unitPrice)}</li>)}</ul>
          <h3>История статусов</h3>
          <ol>{order.history.map((event, index) => <li key={index}>{dateFormat.format(new Date(event.at))} · {shopStatuses[event.status]}{event.note ? " · " + event.note : ""}</li>)}</ol>
        </details>)}</div>
      </>}
    </section>}
  </section>;
}

