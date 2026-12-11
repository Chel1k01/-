import { Link, useSearchParams } from "react-router-dom";
import type { PriceEntry } from "../shared/services";
import { rubles } from "./money";
import { PublicSchedule } from "./OperatingSettings";
import "./public-home.css";

type PublicHomeProps = {
  entries?: PriceEntry[];
  error?: string;
};

function ServicePreview({ entries, error }: PublicHomeProps) {
  const services = entries?.filter((entry) => entry.active && entry.kind === "WORK").slice(0, 5);

  return (
    <section className="public-home__services" aria-labelledby="public-services-title">
      <header className="public-home__section-head">
        <h2 id="public-services-title">Услуги и цены</h2>
        <Link className="public-home__text-link" to="/ceny/">Весь прайс</Link>
      </header>
      {error && <p className="public-home__catalog-notice" role="status">Прайс временно недоступен. Стоимость можно уточнить при записи.</p>}
      {!error && services === undefined && <p className="public-home__catalog-notice" role="status">Загружаем прайс…</p>}
      {!error && services?.length === 0 && <p className="public-home__catalog-notice">В прайсе пока нет услуг. Расскажите нам, что нужно проверить.</p>}
      {services && services.length > 0 && (
        <ul className="public-home__price-list">
          {services.map((service) => (
            <li className="public-home__price-row" key={service.id}>
              <div className="public-home__price-name">
                <Link to={service.slug ? "/uslugi/#" + encodeURIComponent(service.slug) : "/uslugi/"}>{service.name}</Link>
                {service.description && <p>{service.description}</p>}
              </div>
              <strong className="public-home__price-value">от {rubles.format(service.price)}</strong>
              <Link className="public-home__price-action" to={"/zapis/?service=" + encodeURIComponent(service.id)} aria-label={"Записаться на услугу «" + service.name + "»"}>Записаться</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PublicHome({ entries, error }: PublicHomeProps) {
  const [searchParams] = useSearchParams();
  const catalogFirst = searchParams.get("design") === "service-index";

  return (
    <div className={catalogFirst ? "public-home public-home--catalog-first" : "public-home"}>
      <section className="public-home__hero" aria-labelledby="public-home-title">
        <div className="public-home__hero-content">
          <div className="public-home__hero-copy">
            <h1 id="public-home-title">Автосервис <span>«АвтоКонтур»</span></h1>
            <p>Диагностика, обслуживание и ремонт. Выберите услугу, а после осмотра согласуем перечень работ и стоимость.</p>
            <div className="public-home__actions">
              <Link to="/zapis/" className="public-home__button">Записаться в сервис</Link>
              <PublicSchedule compact />
            </div>
          </div>
          <aside className="public-home__hero-aside" aria-labelledby="public-account-title">
            <div className="public-home__account">
              <h2 id="public-account-title">Уже записались?</h2>
              <p>Посмотрите время визита, смету и статус ремонта.</p>
              <Link to="/kabinet/">Открыть мои заявки</Link>
            </div>
          </aside>
        </div>
      </section>

      <ServicePreview entries={entries} error={error} />

      <section className="public-home__visit" aria-labelledby="public-visit-title">
        <div className="public-home__visit-intro">
          <h2 id="public-visit-title">Как проходит визит</h2>
          <Link className="public-home__text-link" to="/kontakty/">График работы</Link>
        </div>
        <ul className="public-home__visit-steps">
          <li><h3>Запись</h3><p>Оставьте контакты, данные автомобиля и выберите удобное время.</p></li>
          <li><h3>Осмотр и смета</h3><p>Мастер осмотрит автомобиль. В личном кабинете можно посмотреть и согласовать смету.</p></li>
          <li><h3>Ремонт и выдача</h3><p>Следите за статусом ремонта в личном кабинете. Завершённый визит сохранится в истории.</p></li>
        </ul>
      </section>
    </div>
  );
}
