/// <reference types="vite/client" />
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { questionLimits } from "../shared/questions";
import { api } from "./api";
import { pagesDemo } from "./pages-mode";
import "./faq-page.css";

const faq = [
  {
    question: "Как записаться на обслуживание?",
    answer: "Выберите дату, время и нужные работы. Мастер-приёмщик подтвердит визит после получения заявки.",
    link: ["/zapis/", "Записаться"]
  },
  {
    question: "Можно записаться на несколько работ сразу?",
    answer: "Да. Отметьте нужные услуги в прайсе или выберите готовый набор. В одной заявке сохранятся все позиции.",
    link: ["/uslugi/", "Выбрать работы"]
  },
  {
    question: "Какие автомобили вы обслуживаете?",
    answer: "Специализируемся на Hyundai и Kia. Если нужно уточнить возможность ремонта другой марки, укажите модель в вопросе.",
    link: ["/faq/#zadat-vopros", "Уточнить по модели"]
  },
  {
    question: "Что делать, если я слышу стук или скрип и не знаю, в чём причина?",
    answer: "Опишите, когда появляется звук, например при торможении или на неровностях. На странице услуг можно выбрать набор проверки по симптому.",
    link: ["/uslugi/?view=sets", "Посмотреть наборы"]
  },
  {
    question: "Цена в прайсе окончательная?",
    answer: "В прайсе указаны ориентиры. После диагностики приёмщик составит смету с перечнем работ и запчастей. Согласованные позиции войдут в заказ-наряд.",
    link: ["/usloviya-zapisi/", "Условия записи"]
  },
  {
    question: "Можно ли приехать со своими запчастями?",
    answer: "До визита уточните у приёмщика, подходят ли детали. Укажите модель автомобиля и артикулы, если они известны.",
    link: ["/faq/#zadat-vopros", "Спросить о запчастях"]
  },
  {
    question: "Где посмотреть результаты осмотра и ход работ?",
    answer: "Откройте «Мои заявки» и выберите нужный визит. В карточке видны текущий этап, смета и готовность автомобиля.",
    link: ["/kabinet/", "Мои заявки"]
  },
  {
    question: "Как перенести или отменить визит?",
    answer: "Откройте запись в разделе «Мои заявки». Если перенос или отмена доступны на текущем этапе, в карточке появятся соответствующие действия.",
    link: ["/kabinet/", "Управлять записью"]
  },
  {
    question: "Когда оплачиваются работы?",
    answer: "После выполнения работ оплата фиксируется в заказ-наряде. Подробности по смете и оплате описаны в условиях записи.",
    link: ["/usloviya-zapisi/", "Смета и оплата"]
  },
  {
    question: "Можно ли оставить отзыв, если я записывался по телефону?",
    answer: "Да. Отзыв доступен зарегистрированному клиенту независимо от способа записи.",
    link: ["/o-servise/#ostavit-otzyv", "Оставить отзыв"]
  },
  {
    question: "Как найти запчасть для Hyundai или Kia?",
    answer: "Введите артикул или название. Если артикул неизвестен, выберите марку, модель и год выпуска. VIN можно указать в гараже для уточнения применимости менеджером.",
    link: ["/avtozapchasti/#podbor", "Подобрать запчасть"]
  },
  {
    question: "Что значит «Требуется проверка» в карточке запчасти?",
    answer: "Для уверенного подбора не хватает данных об автомобиле или детали. При оформлении можно передать заказ менеджеру на проверку. Предложения поставщиков различаются ценой, остатком и сроком.",
    link: ["/avtozapchasti/", "Посмотреть каталог"]
  },
  {
    question: "Как получить заказ запчастей?",
    answer: "В корзине проверьте количество и сумму. При оформлении выберите пункт самовывоза или укажите адрес доставки. Условия получения подтвердит менеджер.",
    link: ["/avtozapchasti/?view=cart", "Открыть корзину"]
  },
  {
    question: "Где посмотреть статус заказа запчастей?",
    answer: "Откройте «Мои заказы» в разделе запчастей. Нажмите на номер заказа, чтобы увидеть позиции, историю статусов и комментарий менеджера. Гостевые заказы доступны в браузере, в котором их оформили.",
    link: ["/avtozapchasti/?view=orders", "Открыть мои заказы"]
  }
] as const;

const moscowMap = "https://www.openstreetmap.org/export/embed.html?bbox=37.40%2C55.63%2C37.86%2C55.88&layer=mapnik";
const address = import.meta.env.VITE_SERVICE_ADDRESS?.trim();
const embed = import.meta.env.VITE_SERVICE_MAP_EMBED_URL?.trim();
const mapSrc = embed && /^https:\/\/(?:www\.openstreetmap\.org\/export\/embed\.html\?|yandex\.ru\/map-widget\/)/i.test(embed) ? embed : moscowMap;
const mapHref = address ? `https://yandex.ru/maps/?text=${encodeURIComponent(address)}` : "https://www.openstreetmap.org/#map=11/55.752/37.620";

function QuestionForm() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<"sent" | "">("");
  const [error, setError] = useState("");
  const requestKey = useRef<string | undefined>(undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    requestKey.current ??= window.crypto.randomUUID?.();
    setPending(true);
    setResult("");
    setError("");
    try {
      await api<{ accepted: boolean }>("customer-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: fields.get("name"), phone: fields.get("phone"), question: fields.get("question"), requestKey: requestKey.current })
      });
      form.reset();
      requestKey.current = undefined;
      setResult("sent");
      window.alert("Мы вам скоро перезвоним");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось отправить вопрос. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return <aside className="faq-contact" id="zadat-vopros" aria-labelledby="faq-contact-title">
    <h2 id="faq-contact-title">Задать вопрос</h2>
    <p>Приёмщик ответит по указанному телефону.</p>
    <form onSubmit={submit} onChange={() => { requestKey.current = undefined; setResult(""); }}>
      <fieldset disabled={pending}>
        <label>Имя<input name="name" required autoComplete="name" maxLength={questionLimits.name} /></label>
        <label>Телефон<input name="phone" type="tel" required autoComplete="tel" maxLength={questionLimits.phone} /></label>
        <label>Вопрос<textarea name="question" required rows={4} maxLength={questionLimits.question} /></label>
        <button className="faq-action faq-action--primary" type="submit">{pending ? "Отправляем…" : "Отправить вопрос"}</button>
      </fieldset>
      {error && <p className="faq-message" role="alert">{error}</p>}
      {result && <p className="faq-message" role="status">Вопрос принят. Мы вам скоро перезвоним.</p>}
    </form>
    <Link to="/politika-konfidencialnosti/" className="faq-privacy">Как используются данные</Link>
  </aside>;
}

export function FaqPage() {
  const { hash, key } = useLocation();

  useEffect(() => {
    if (hash === "#kak-nas-nayti" || hash === "#zadat-vopros") {
      const frame = requestAnimationFrame(() => {
        const section = document.getElementById(hash.slice(1));
        section?.scrollIntoView({ block: "start" });
        if (hash === "#kak-nas-nayti") section?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [hash, key]);

  return <section className="faq-page garage-shell" aria-labelledby="faq-title">
    <header className="faq-page-head">
      <div><h1 id="faq-title">FAQ</h1><p>Запись, обслуживание и оплата</p></div>
    </header>
    <div className="faq-layout">
      <section className="faq-questions" aria-label="Частые вопросы">
        {faq.map(item => <details key={item.question} name="autocontour-faq">
          <summary>{item.question}</summary>
          <div className="faq-answer">
            <p>{item.answer}</p>
            {(!pagesDemo || /^\/(?:avtozapchasti\/(?:$|#)|uslugi\/|usloviya-zapisi\/)/.test(item.link[0])) &&
              <Link className="faq-action" to={item.link[0]}>{item.link[1]}</Link>}
          </div>
        </details>)}
      </section>
      {pagesDemo ? <aside className="faq-contact">
        <h2>Учебная витрина</h2>
        <p>Форма обратной связи работает в полной версии сайта.</p>
      </aside> : <QuestionForm />}
    </div>
    <section className="faq-map" id="kak-nas-nayti" aria-labelledby="faq-map-title" tabIndex={-1}>
      <div className="faq-map-head">
        <div>
          <h2 id="faq-map-title">Как нас найти?</h2>
          <p>{address ? address : "Автосервис находится в Москве. Точный адрес уточнит мастер-приёмщик при подтверждении визита."}</p>
        </div>
        <a className="faq-action" href={mapHref} target="_blank" rel="noreferrer">{address ? "Проложить маршрут" : "Открыть карту Москвы"}</a>
      </div>
      <iframe src={mapSrc} title={address && mapSrc !== moscowMap ? "Интерактивная карта проезда" : "Интерактивная карта Москвы"} loading="lazy" referrerPolicy="no-referrer" />
    </section>
  </section>;
}
