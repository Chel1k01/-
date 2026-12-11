import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { PublicService, Viewer } from "../shared/services";
import { api } from "./api";
import { readPhoto } from "./photos";
import "./review-page.css";

const ratings = [1, 2, 3, 4, 5];

export function ReviewPage({ viewer, embedded = false }: { viewer: Viewer | null; embedded?: boolean }) {
  const [services, setServices] = useState<PublicService[]>();
  const [catalogError, setCatalogError] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [rating, setRating] = useState(0);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const customer = viewer?.role === "CLIENT";
  const next = new URLSearchParams({ next: embedded ? "/o-servise/#ostavit-otzyv" : "/otzyv/" });
  const Heading = embedded ? "h2" : "h1";

  useEffect(() => {
    if (!customer) return;
    const request = new AbortController();
    void api<PublicService[]>("services", { signal: request.signal }).then(setServices, problem => {
      if (!request.signal.aborted) setCatalogError(problem instanceof Error ? problem.message : "Не удалось загрузить список услуг.");
    });
    return () => request.abort();
  }, [customer, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !customer) return;
    const fields = new FormData(event.currentTarget);
    const file = fields.get("photo");
    setPending(true);
    setError("");
    try {
      const photo = file instanceof File && file.size > 0 ? await readPhoto(file) : undefined;
      await api<{ id: number }>("service-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fields.get("name"), serviceId: fields.get("serviceId"), rating, text: fields.get("text"), photo
        })
      });
      setSubmitted(true);
      setRating(0);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось отправить отзыв. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return <section className="review-page garage-shell" id="ostavit-otzyv" aria-labelledby="review-title">
    <header className="review-page-head">
      <Heading id="review-title">Оставить отзыв</Heading>
      <p>Расскажите об обслуживании. Отзыв появится на сайте после проверки.</p>
    </header>
    <div className="review-page-body">
      {error && <p role="alert" className="review-error">{error}</p>}
      {!customer ? <div className="review-sign-in">
        <p>Отзывы принимаем от зарегистрированных клиентов. Вы можете оставить отзыв о любой услуге сервиса.</p>
        {!viewer && <Link to={`/vhod/?${next}`} className="review-button">Войти или зарегистрироваться</Link>}
        {viewer && <p>Перейдите в роль клиента через меню профиля.</p>}
      </div> : submitted ? <>
        <p role="status">Спасибо! Ваш отзыв отправлен на проверку.</p>
        {!embedded && <div className="review-actions"><Link to="/o-servise/#otzyvy">Посмотреть опубликованные отзывы</Link></div>}
      </> : catalogError ? <>
        <p role="alert" className="review-error">{catalogError}</p>
        <button className="review-button" type="button" onClick={() => {
          setCatalogError("");
          setAttempt(current => current + 1);
        }}>Повторить загрузку</button>
      </> : services === undefined ? <p role="status">Загружаем услуги…</p> : services.length === 0 ?
        <p>Список услуг пока пуст. Загляните позже.</p> :
        <form onSubmit={submit}>
          <fieldset disabled={pending} className="review-fields">
            <label htmlFor="review-name">Ваше имя</label>
            <input id="review-name" name="name" defaultValue={viewer.name} autoComplete="name" maxLength={70} required />
            <label htmlFor="review-service">Услуга</label>
            <select id="review-service" name="serviceId" defaultValue="" required>
              <option value="" disabled>Выберите услугу</option>
              {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select>
            <fieldset className="review-rating">
              <legend>Оценка</legend>
              <div className="review-rating-options">
                {ratings.map(value => <label key={value} data-filled={value <= rating}>
                  <input type="radio" name="rating" value={value} checked={rating === value} onChange={() => setRating(value)}
                    aria-label={`${value} из 5`} required />
                  <span aria-hidden="true">★</span>
                </label>)}
              </div>
            </fieldset>
            <label htmlFor="review-text">Комментарий <span className="review-optional">(необязательно)</span></label>
            <textarea id="review-text" name="text" rows={4} maxLength={2000} />
            <label htmlFor="review-photo">Фото <span className="review-optional">(необязательно)</span></label>
            <input id="review-photo" name="photo" type="file" accept="image/jpeg,image/png" aria-describedby="review-photo-help" />
            <p id="review-photo-help" className="review-optional">Один файл JPEG или PNG до 1 МБ. Имя и фото будут видны в опубликованном отзыве.</p>
            <button className="review-button" type="submit">{pending ? "Отправляем…" : "Отправить отзыв"}</button>
          </fieldset>
        </form>}
    </div>
  </section>;
}
