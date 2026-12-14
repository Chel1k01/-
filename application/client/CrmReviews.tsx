import { useEffect, useState, type FormEvent } from "react";
import { hasCrmSection } from "../shared/crm-access";
import { serviceReviewStatuses, type ReviewComment, type ReviewModerationPage, type ServiceReview, type ServiceReviewStatus } from "../shared/service-reviews";
import type { Viewer } from "../shared/services";
import { api, ApiError } from "./api";
import "./crm-reviews.css";

const statuses: ServiceReviewStatus[] = ["PUBLISHED", "PENDING", "HIDDEN"];
const staffDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });

function ReviewComments({ reviewId, count }: { reviewId: number; count: number }) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<ReviewComment[]>();
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [sendError, setSendError] = useState("");
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState(false);
  const path = `service-reviews/moderation/${reviewId}/comments`;

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setLoadError("");
    void api<ReviewComment[]>(path, { signal: request.signal }).then(result => {
      if (!request.signal.aborted) setComments(result);
    }, problem => {
      if (!request.signal.aborted) setLoadError(problem instanceof Error ? problem.message : "Не удалось загрузить комментарии.");
    });
    return () => request.abort();
  }, [open, path, retry]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const text = new FormData(form).get("text");
    setPending(true);
    setSaved(false);
    setSendError("");
    try {
      const comment = await api<ReviewComment>(path, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text })
      });
      setComments(current => [comment, ...(current ?? []).filter(item => item.id !== comment.id)]);
      setSaved(true);
      form.reset();
    } catch (problem) {
      setSendError(problem instanceof Error ? problem.message : "Не удалось сохранить комментарий.");
    } finally {
      setPending(false);
    }
  }

  return <details className="crm-review-comments" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Внутренние комментарии ({comments?.length ?? count})</summary>
    <p>Видны сотрудникам, у которых есть доступ к отзывам.</p>
    {loadError && <p className="crm-review-error" role="alert">{loadError}</p>}
    {loadError && <button className="crm-button crm-button--plain" type="button" onClick={() => setRetry(value => value + 1)}>Повторить загрузку</button>}
    {open && !comments && !loadError && <p role="status">Загружаем комментарии…</p>}
    {comments?.length === 0 && <p>Комментариев пока нет.</p>}
    {!!comments?.length && <ol className="crm-review-comment-list">
      {comments.map(comment => <li key={comment.id}>
        <div className="crm-review-comment-meta"><strong>{comment.authorName}</strong>
          <time dateTime={comment.createdAt}>{staffDate.format(new Date(comment.createdAt))} МСК</time></div>
        <p>{comment.text}</p>
      </li>)}
    </ol>}
    {comments && <form className="crm-review-comment-form" onSubmit={submit}>
      <label>Комментарий<textarea name="text" required rows={3} maxLength={2000} disabled={pending} /></label>
      <button className="crm-button" type="submit" disabled={pending}>{pending ? "Сохраняем…" : "Добавить комментарий"}</button>
      {saved && <p className="crm-review-notice" role="status">Комментарий добавлен.</p>}
      {sendError && <p className="crm-review-error" role="alert">{sendError}</p>}
    </form>}
  </details>;
}

export function CrmReviews({ viewer }: { viewer: Viewer | null }) {
  const allowed = hasCrmSection(viewer, "reviews");
  const [status, setStatus] = useState<ServiceReviewStatus>("PUBLISHED");
  const [counts, setCounts] = useState<ReviewModerationPage["counts"]>();
  const [before, setBefore] = useState<number>();
  const [page, setPage] = useState<ReviewModerationPage>();
  const [pending, setPending] = useState<number>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    const request = new AbortController();
    const filter = new URLSearchParams({ status });
    if (before !== undefined) filter.set("before", String(before));
    void api<ReviewModerationPage>(`service-reviews/moderation?${filter}`, { signal: request.signal }).then(result => {
      if (request.signal.aborted) return;
      setPage(result);
      setCounts(result.counts);
    }, problem => {
      if (!request.signal.aborted) setError(problem instanceof Error ? problem.message : "Не удалось загрузить отзывы.");
    });
    return () => request.abort();
  }, [allowed, status, before, refresh]);

  function changePage(nextStatus: ServiceReviewStatus, cursor?: number) {
    setStatus(nextStatus);
    setBefore(cursor);
    setPage(undefined);
    setNotice("");
    setError("");
  }

  async function moderate(review: ServiceReview, destination: "PUBLISHED" | "HIDDEN") {
    if (pending !== undefined) return;
    setPending(review.id);
    setError("");
    setNotice("");
    try {
      await api(`service-reviews/moderation/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: destination, expectedStatus: status })
      });
      setPage(current => current && { ...current, reviews: current.reviews.filter(item => item.id !== review.id) });
      setNotice(destination === "PUBLISHED" ? "Отзыв опубликован." : "Отзыв скрыт.");
      setRefresh(current => current + 1);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось изменить статус.");
      if (problem instanceof ApiError && problem.status === 409) setRefresh(current => current + 1);
    } finally {
      setPending(undefined);
    }
  }

  return <section className="page info crm-reviews" aria-labelledby="crm-reviews-title">
    <h1 id="crm-reviews-title">Отзывы клиентов</h1>
    {!allowed ? <p>Раздел доступен сотрудникам с правом модерации отзывов.</p> : <>
      <div className="crm-review-tabs" role="group" aria-label="Статус отзыва">
        {statuses.map(next => <button className="crm-button" key={next} type="button" disabled={pending !== undefined}
          aria-pressed={status === next} onClick={() => { if (status !== next) changePage(next); }}>
          {serviceReviewStatuses[next]}{counts && ` (${counts[next]})`}
        </button>)}
        <button className="crm-button" type="button" disabled={pending !== undefined}
          onClick={() => { setError(""); setNotice(""); setPage(undefined); setRefresh(current => current + 1); }}>Обновить</button>
      </div>
      {error && <p className="crm-review-error" role="alert">{error}</p>}
      {notice && <p className="crm-review-notice" role="status">{notice}</p>}
      {!page && !error && <p role="status">Загружаем отзывы…</p>}
      {page?.reviews.length === 0 && <p>В этом разделе пока нет отзывов.</p>}
      {page && <ul className="crm-review-list">
        {page.reviews.map(review => <li key={review.id}>
          <article>
            <div className="crm-review-detail">
              <h2>{review.authorName}</h2>
              <p className="crm-review-date">{review.serviceName} · <time dateTime={review.createdAt}>{staffDate.format(new Date(review.createdAt))}</time></p>
              <p className="crm-review-grade" aria-label={`Оценка ${review.rating} из 5`}>{review.rating} / 5</p>
              {review.text && <p className="crm-review-text">{review.text}</p>}
              {review.hasPhoto && <a href={`/api/service-reviews/moderation/${review.id}/photo`} target="_blank" rel="noreferrer">Открыть фото</a>}
            </div>
            <div className="crm-review-actions">
              {status !== "PUBLISHED" && <button type="button" className="crm-button crm-button--primary" disabled={pending !== undefined}
                onClick={() => void moderate(review, "PUBLISHED")}>Опубликовать</button>}
              {status !== "HIDDEN" && <button type="button" className="crm-button" disabled={pending !== undefined}
                onClick={() => void moderate(review, "HIDDEN")}>Скрыть</button>}
            </div>
            <ReviewComments reviewId={review.id} count={review.commentCount} />
          </article>
        </li>)}
      </ul>}
      <div className="crm-review-pagination">
        {before !== undefined && <button type="button" className="crm-button" disabled={pending !== undefined}
          onClick={() => changePage(status)}>К новым отзывам</button>}
        {page?.nextBefore && <button type="button" className="crm-button" disabled={pending !== undefined}
          onClick={() => changePage(status, page.nextBefore ?? undefined)}>Показать более ранние</button>}
      </div>
    </>}
  </section>;
}
