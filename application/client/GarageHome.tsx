import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Viewer, VisitSlot } from "../shared/services";
import { api } from "./api";
import "./garage.css";
import { GarageJourney } from "./GarageJourney";
import { ServiceConfigurator, type PublicCatalog } from "./ServiceConfigurator";
import { pagesDemo, publicAsset } from "./pages-mode";

const moscowDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });
const slotDate = new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", day: "numeric", month: "long" });

function NearestVisit() {
  const [slot, setSlot] = useState<VisitSlot | null>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const day = moscowDay.format(new Date());
    api<{ nearest: VisitSlot | null }>(`slots/nearest?day=${day}`, { signal: controller.signal })
      .then(result => setSlot(result.nearest))
      .catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, []);

  const loading = slot === undefined && !unavailable;
  return <div className="garage-slot" aria-busy={loading}>
    <span>Ближайшее свободное время</span>
    {slot ? <Link to={`/zapis/?${new URLSearchParams({ day: slot.day, time: slot.time })}`}>
      <time dateTime={`${slot.day}T${slot.time}:00+03:00`}>
        {slotDate.format(new Date(`${slot.day}T00:00:00Z`))} <b>{slot.time}</b> <small>МСК</small>
      </time>
      <span aria-hidden="true">→</span>
    </Link> : loading ? <div className="garage-slot-loading" role="status">
      <span className="garage-visually-hidden">Проверяем расписание</span><span className="garage-skeleton" aria-hidden="true" />
    </div> : <strong role="status">{unavailable ? "График временно недоступен" : "Свободных мест пока нет"}</strong>}
  </div>;
}

export function GarageHome({ entries, error, viewer }: PublicCatalog & { viewer: Viewer | null }) {
  const canBook = !viewer || viewer.role === "CLIENT";
  return <div className="garage-home">
    <section className="garage-hero" aria-labelledby="garage-title">
      <div className="garage-hero-inner garage-shell">
        <div className="garage-hero-copy">
          <p className="garage-location">Автосервис в Москве</p>
          <h1 id="garage-title">Сервис для<br />Hyundai и Kia</h1>
          <p className="garage-lead">Диагностика, ТО и ремонт корейских автомобилей. После осмотра согласуем работы и стоимость.</p>
          <div className="garage-actions">
            <Link to={pagesDemo ? "/uslugi/" : "/zapis/"} className="garage-button">
              {pagesDemo ? "Посмотреть услуги и цены" : "Записаться на обслуживание"}
            </Link>
            <a href="#garage-visit-title" className="garage-link">Как проходит визит</a>
          </div>
          {canBook && !pagesDemo && <NearestVisit />}
        </div>
        <figure className="garage-hero-art">
          <picture>
            <source media="(max-width: 740px), (max-width: 960px) and (max-height: 500px) and (pointer: coarse)"
              srcSet="data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'/%3E" />
            <img src={publicAsset("/images/sorento-workshop.webp")} width={1440} height={960}
              alt="Графитовый Kia Sorento в ремонтном боксе" loading="eager" fetchPriority="high" />
          </picture>
          <figcaption>Иллюстрация</figcaption>
        </figure>
      </div>
    </section>
    <GarageJourney canBook={canBook} />
    <ServiceConfigurator entries={entries} error={error} viewer={viewer} />
  </div>;
}
