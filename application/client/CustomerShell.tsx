/// <reference types="vite/client" />
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { crmStartPath } from "../shared/crm-access";
import { hourLabel, roleLabels, weekdays, type Viewer, type WorkWeek } from "../shared/services";
import type { ServiceReviewFeed } from "../shared/service-reviews";
import { api } from "./api";
import { Notifications } from "./Communications";
import { pagesDemo, publicAsset } from "./pages-mode";
import { phoneLink, publicAddress, publicPhone, serviceMap } from "./public-contact";
import "./customer-shell.css";

const publicLinks = [
  ["/uslugi/", "Услуги и цены"], ["/avtozapchasti/", "Запчасти"],
  ["/faq/", "FAQ"], ["/o-servise/", "О сервисе"]
] as const;

type OpenMenu = "navigation" | "account";

function NavLinks({ from, to, onClose }: { from: number; to: number; onClose: () => void }) {
  return publicLinks.slice(from, to).map(([path, label]) => <NavLink key={path} to={path} onClick={onClose}>{label}</NavLink>);
}

export function CustomerHeader({ viewer, onLogout }: {
  viewer: Viewer | null; onLogout: () => void;
}) {
  const [open, setOpen] = useState<OpenMenu>();
  const shell = useRef<HTMLElement>(null);
  const hamburger = useRef<HTMLButtonElement>(null);
  const account = useRef<HTMLButtonElement>(null);
  const { key } = useLocation();
  const close = () => setOpen(undefined);
  const staff = viewer && viewer.role !== "CLIENT";

  useEffect(() => setOpen(undefined), [key]);
  useEffect(() => {
    if (!open) return;
    const links = open === "account" ? "#customer-account-menu nav a[href]" : "#customer-mobile-navigation a[href]";
    const focus = requestAnimationFrame(() => shell.current?.querySelector<HTMLAnchorElement>(links)?.focus({ preventScroll: true }));
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !shell.current?.contains(event.target)) setOpen(undefined);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(undefined);
      (open === "account" ? account : hamburger).current?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      cancelAnimationFrame(focus);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const toggle = (menu: OpenMenu) => setOpen(current => current === menu ? undefined : menu);

  return <header className="customer-header" ref={shell}>
    <div className="customer-header-inner">
      <button className="customer-icon-button customer-hamburger" type="button" ref={hamburger}
        aria-label="Разделы сайта" aria-controls="customer-mobile-navigation" aria-expanded={open === "navigation"}
        onClick={() => toggle("navigation")}><span className="customer-icon-menu" aria-hidden="true" /></button>
      <nav className="customer-navigation customer-navigation-left" aria-label="Услуги и запчасти">
        <NavLinks from={0} to={2} onClose={close} />
      </nav>
      <Link to="/" className="customer-wordmark" onClick={close}>АвтоКонтур</Link>
      <nav className="customer-navigation customer-navigation-right" aria-label="Об автосервисе">
        <NavLinks from={2} to={4} onClose={close} />
      </nav>
      {!pagesDemo && <div className="customer-header-actions">
        {viewer && <Notifications key={`${viewer.id}:${viewer.role}`} role={viewer.role} iconOnly onOpen={close} />}
        <button className="customer-icon-button customer-account-button" type="button" ref={account}
          aria-label="Меню пользователя" aria-controls="customer-account-menu" aria-expanded={open === "account"}
          onClick={() => toggle("account")}><span className="customer-icon-person" aria-hidden="true" /></button>
      </div>}
    </div>
    <nav id="customer-mobile-navigation" className="customer-popover customer-mobile-navigation" aria-label="Разделы сайта" hidden={open !== "navigation"}>
      <NavLinks from={0} to={4} onClose={close} />
    </nav>
    <div id="customer-account-menu" className="customer-popover customer-account-menu" hidden={open !== "account"}>
      {open === "account" && (viewer ? <>
        <div className="customer-account-name">
          <strong>{viewer.name}</strong>
          <span>{roleLabels[viewer.role]}</span>
        </div>
        <nav className="customer-account-links" aria-label="Меню пользователя">
          {staff ? <Link to={crmStartPath(viewer)} onClick={close}>Открыть CRM</Link> : <>
            <section className="customer-account-group" aria-labelledby="account-service">
              <h2 id="account-service">Сервис</h2>
              <Link to="/kabinet/" onClick={close}>Мои заявки</Link>
              <Link to="/zapis/" onClick={close}>Записаться</Link>
            </section>
            <section className="customer-account-group" aria-labelledby="account-parts">
              <h2 id="account-parts">Запчасти</h2>
              <Link to="/avtozapchasti/?view=cart" onClick={close}>Корзина</Link>
              <Link to="/avtozapchasti/?view=orders" onClick={close}>Мои заказы</Link>
            </section>
            <Link className="customer-account-garage" to="/garazh/" onClick={close}>
              Мой гараж <span aria-hidden="true">→</span>
            </Link>
          </>}
        </nav>
        <button type="button" className="customer-logout" onClick={() => { close(); onLogout(); }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 5H5v14h5m5-12 5 5-5 5m5-5H9"/>
          </svg>
          Выйти
        </button>
      </> : <nav className="customer-account-links" aria-label="Меню пользователя">
        <Link to="/vhod/" onClick={close}>Войти в личный кабинет</Link>
      </nav>)}
    </div>
  </header>;
}

const moscowClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", weekday: "short", hour: "numeric", hourCycle: "h23" });
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function scheduleInfo(week: WorkWeek, now: Date) {
  const parts = moscowClock.formatToParts(now);
  const day = days.indexOf(parts.find(part => part.type === "weekday")?.value ?? "");
  const hour = Number(parts.find(part => part.type === "hour")?.value);
  const today = week[day];
  if (today && hour >= today.start && hour < today.end) return { open: true, today, status: `Открыто до ${hourLabel(today.end)}` };
  for (let offset = 0; offset <= 7; offset += 1) {
    const hours = week[(day + offset) % 7];
    if (!hours || (offset === 0 && hour >= hours.start)) continue;
    const dayLabel = offset === 0 ? "сегодня" : offset === 1 ? "завтра" : weekdays[(day + offset) % 7].toLowerCase();
    return { open: false, today, status: `Закрыто. Откроемся ${dayLabel} в ${hourLabel(hours.start)}` };
  }
  return { open: false, today, status: "Закрыто. График уточняется" };
}

function FooterSchedule() {
  const [week, setWeek] = useState<WorkWeek>();
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const controller = new AbortController();
    api<{ week: WorkWeek }>("work-schedule", { signal: controller.signal }).then(result => setWeek(result.week))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  if (!week) return <p className="customer-footer-note" role="status">{failed ? "График пока недоступен" : "Уточняем часы работы"}</p>;
  const { today, status, open } = scheduleInfo(week, now);
  const first = week[0];
  const daily = first && week.every(day => day?.start === first.start && day.end === first.end);
  return <div className="customer-footer-schedule">
    <p className="customer-open-status" data-open={open}>{status}</p>
    {today && <p className="customer-footer-hours"><strong>{hourLabel(today.start)}–{hourLabel(today.end)}</strong> {daily ? "ежедневно" : "сегодня"} МСК</p>}
    {!daily && <details className="customer-schedule-details"><summary>Часы работы по дням</summary>
      <dl>{weekdays.map((day, index) => {
        const hours = week[index];
        return <div key={day}><dt>{day}</dt><dd>{hours ? `${hourLabel(hours.start)}–${hourLabel(hours.end)}` : "Выходной"}</dd></div>;
      })}</dl>
    </details>}
  </div>;
}

const publicInn = import.meta.env.VITE_SERVICE_INN?.trim();
const publicOgrn = import.meta.env.VITE_SERVICE_OGRN?.trim();
const publicWarranty = import.meta.env.VITE_SERVICE_WARRANTY?.trim();
const mapPreview = import.meta.env.VITE_SERVICE_MAP_PREVIEW?.trim();
const ratingNumber = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });

const social = [
  { label: "ВКонтакте", symbol: "VK", icon: null },
  { label: "Telegram", symbol: "TG", icon: "M3 9.5 21 3l-4.1 17-5.3-4.2L9 18v-5l8-6-10 5Z" },
  { label: "WhatsApp", symbol: "WA", icon: "M4 20.5 5 17a8 8 0 1 1 3.2 2.4L4 20.5Zm5-13c-.8.3-1.1 1-.7 2 .7 2 2.5 3.8 4.7 4.6 1 .3 1.8-.2 2.1-.9l.4-.7-2.2-1.1-.8 1a6 6 0 0 1-2.6-2.4l.7-.9-.9-2.2Z" }
];

function useTimedNotice() {
  const [message, setMessage] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function show(next: string) {
    window.clearTimeout(timer.current);
    setMessage(next);
    timer.current = window.setTimeout(() => setMessage(""), 5000);
  }
  return { message, show };
}

function SocialLinks({ messengerOnly = false }: { messengerOnly?: boolean }) {
  const notice = useTimedNotice();
  return <><div className="customer-social" aria-label={messengerOnly ? "Мессенджеры" : "Социальные сети"}>
    {social.slice(messengerOnly ? 1 : 0).map(({ label, symbol, icon }) => <button key={label} type="button"
      aria-label={messengerOnly || icon ? label : `${symbol} — ${label}`} title={label}
      onClick={() => notice.show(`Ссылка на ${label} скоро появится.`)}>
      {messengerOnly ? label : icon ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg> : symbol}
    </button>)}
  </div><p className="customer-footer-response" role="status">{notice.message}</p></>;
}

function FooterColumn({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return <div className="customer-footer-column" id={id}>
    <section className="customer-footer-desktop"><h2>{title}</h2>{children}</section>
    <details className="customer-footer-compact"><summary>{title}</summary>{children}</details>
  </div>;
}

function FooterContacts() {
  return <div className="customer-footer-contacts">
    {phoneLink ? <a className="customer-footer-phone" href={phoneLink}>{publicPhone}</a> : <p className="customer-footer-note">Телефон <span aria-label="уточняется">—</span></p>}
    <address>{publicAddress}</address>
    {mapPreview?.startsWith("/images/") && <Link className="customer-map-preview" to={serviceMap} aria-label="Открыть карту">
      <img src={publicAsset(mapPreview)} width={300} height={150} alt="Карта проезда к автосервису" loading="lazy" decoding="async" />
    </Link>}
    <Link to={serviceMap} className="customer-footer-map">Проложить маршрут</Link>
    <SocialLinks messengerOnly />
    {!pagesDemo && <Link className="customer-footer-booking" to="/zapis/">Записаться</Link>}
  </div>;
}

export function CustomerFooter({ homeCatalogReady }: { homeCatalogReady: boolean }) {
  const [showTop, setShowTop] = useState(false);
  const [rating, setRating] = useState<Pick<ServiceReviewFeed, "rating" | "reviewCount">>();
  const catalogNotice = useTimedNotice();
  const serviceNotice = useTimedNotice();
  const { hash, key } = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = pagesDemo ? "service-reviews" : "service-reviews/summary";
    void api<Pick<ServiceReviewFeed, "rating" | "reviewCount">>(endpoint, { signal: controller.signal }).then(setRating, () => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const check = () => setShowTop(window.scrollY > 560);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);

  useEffect(() => {
    if (hash !== "#kontakty" && hash !== "#grafik-raboty") return;
    const target = document.getElementById(hash.slice(1));
    const details = target?.querySelector<HTMLDetailsElement>(".customer-footer-compact");
    if (details) details.open = true;
    target?.scrollIntoView({ block: "start" });
  }, [hash, key, homeCatalogReady]);

  return <>
    <footer className="customer-footer" aria-label="АвтоКонтур и контакты">
      <div className="customer-footer-wrap customer-footer-grid">
        <section className="customer-footer-brand" aria-label="АвтоКонтур">
          <Link className="customer-wordmark" to="/">АвтоКонтур</Link>
          <p>{pagesDemo ? "Учебный проект автосервиса Hyundai и Kia" : "Запчасти и ремонт с 2010 года"}</p>
          <div className="customer-footer-schedule-anchor" id="grafik-raboty"><FooterSchedule /></div>
          {rating?.rating != null && <Link to="/o-servise/#otzyvy" className="customer-rating"
            aria-label={`Рейтинг ${ratingNumber.format(rating.rating)} из 5 по ${rating.reviewCount} отзывам`}>
            <span aria-hidden="true">★</span> {ratingNumber.format(rating.rating)} из 5
          </Link>}
          <SocialLinks />
        </section>
        <FooterColumn title="Каталог">
          <ul className="customer-footer-links">
            <li><Link to="/avtozapchasti/">Каталог запчастей</Link></li>
            <li><Link to="/avtozapchasti/#podbor">Подбор по {pagesDemo ? "автомобилю" : "VIN"}</Link></li>
            {!pagesDemo && <li><Link to="/garazh/">Мой гараж</Link></li>}
            <li><button type="button" onClick={() => catalogNotice.show("Наличие оригинальных деталей и аналогов уточняется по артикулу.")}>Оригинал и аналоги</button></li>
            <li><Link to="/avtozapchasti/?promo=yes">Акции</Link></li>
          </ul>
          <p className="customer-footer-response" role="status">{catalogNotice.message}</p>
        </FooterColumn>
        <FooterColumn title="Сервис">
          <ul className="customer-footer-links">
            <li><Link to="/uslugi/">Услуги и цены</Link></li>
            {!pagesDemo && <li><Link to="/zapis/">Запись онлайн</Link></li>}
            {!pagesDemo && <li><Link to="/kabinet/">Мои заявки</Link></li>}
            <li><button type="button" onClick={() => serviceNotice.show(publicWarranty || "Условия гарантии уточняются перед согласованием работ.")}>Гарантия</button></li>
            <li><Link to="/usloviya-zapisi/">Оплата работ</Link></li>
            <li><Link to="/avtozapchasti/?sort=delivery">Сроки поставки деталей</Link></li>
          </ul>
          <p className="customer-footer-response" role="status">{serviceNotice.message}</p>
        </FooterColumn>
        <FooterColumn title="Контакты" id="kontakty"><FooterContacts /></FooterColumn>
      </div>
      <div className="customer-footer-legal">
        <div className="customer-footer-wrap">
          <span>© 2026 АвтоКонтур</span>
          <span>ИНН {publicInn || "—"}</span><span>ОГРН {publicOgrn || "—"}</span>
          <Link to="/politika-konfidencialnosti/">Политика конфиденциальности</Link>
        </div>
      </div>
    </footer>
    {showTop && <button className="customer-back-top" type="button" aria-label="Вернуться наверх" title="Наверх"
      onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>↑</button>}
    {!pagesDemo && <div className="customer-mobile-dock" aria-label="Связаться с сервисом">
      {phoneLink ? <a href={phoneLink}>Позвонить</a> : <Link to="/#kontakty">Контакты</Link>}
      <Link className="customer-footer-booking" to="/zapis/">Записаться</Link>
    </div>}
  </>;
}
