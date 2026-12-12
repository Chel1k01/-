import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import type { Viewer } from "../shared/services";
import type { ServiceReview, ServiceReviewFeed } from "../shared/service-reviews";
import { api } from "./api";
import { ReviewPage } from "./ReviewPage";
import { pagesDemo, publicAsset } from "./pages-mode";
import "./about-service.css";

const gallery = [
  { src: "/images/sorento-workshop.webp", mobileSrc: "/images/sorento-workshop-mobile.webp", alt: "Kia Sorento в ремонтной зоне" },
  { src: "/images/journey-inspection.webp", alt: "Осмотр автомобиля Kia" },
  { src: "/images/journey-service.webp", alt: "Работы в ремонтной зоне" },
  { src: "/images/journey-pickup.webp", alt: "Автомобиль перед выдачей" }
];
const reviewNumber = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const clientNumber = new Intl.NumberFormat("ru-RU");
const reviewDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "Europe/Moscow" });

type ReviewSlide = ServiceReview & { photoUrl?: string };

function Stars({ rating }: { rating: number | null }) {
  const value = rating === null ? "Оценки пока нет" : `${reviewNumber.format(rating)} из 5`;
  return <span className="about-stars" role="img" aria-label={value}>
    <span aria-hidden="true">★★★★★</span>
    <span className="about-stars-fill" style={{ width: `${(rating ?? 0) * 20}%` }} aria-hidden="true">★★★★★</span>
  </span>;
}

function ServiceGallery({ reduced }: { reduced: boolean }) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = section.current;
    if (!element || reduced) return;
    const pinned = element.querySelector(".about-gallery-sticky");
    if (!pinned) return;
    let frame = 0;
    let inset = 0;
    let distance = 1;
    const applyScroll = () => {
      frame = 0;
      const covered = inset - element.getBoundingClientRect().top;
      const progress = Math.max(0, Math.min(1, covered / distance));
      element.style.setProperty("--about-gallery-shift", `${progress * 236}px`);
    };
    function onScroll() {
      if (!frame) frame = requestAnimationFrame(applyScroll);
    }
    const updateGeometry = () => {
      inset = parseFloat(getComputedStyle(pinned).top) || 0;
      distance = Math.max(1, element.offsetHeight - pinned.getBoundingClientRect().height);
      onScroll();
    };
    const sizes = new ResizeObserver(updateGeometry);
    sizes.observe(element);
    sizes.observe(pinned);
    updateGeometry();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      sizes.disconnect();
      cancelAnimationFrame(frame);
      element.style.removeProperty("--about-gallery-shift");
    };
  }, [reduced]);

  return <section className="about-service-gallery" aria-labelledby="about-service-title" ref={section}>
    <div className="about-gallery-sticky">
      <div className="garage-shell about-gallery-content">
        {gallery.map(({ src, mobileSrc, alt }, index) => <div className="about-gallery-photo" key={src}>
          <picture>
            {mobileSrc && <source media="(max-width: 740px)" srcSet={publicAsset(mobileSrc)} />}
            <img src={publicAsset(src)} alt={alt} width={index === 0 ? 1440 : 960} height={index === 0 ? 960 : 640}
              loading="eager" decoding="async" fetchPriority={index === 0 ? "high" : "auto"} />
          </picture>
        </div>)}
        <div className="about-gallery-title">
          <h1 id="about-service-title">Нас выбирают</h1>
          <p>Диагностика, обслуживание и ремонт Hyundai и Kia в Москве.</p>
          {!pagesDemo && <Link to="/zapis/">Записаться на обслуживание</Link>}
        </div>
        <span className="about-gallery-caption">Фотографии иллюстрируют виды работ</span>
      </div>
    </div>
  </section>;
}

function AnimatedClients({ value, reduced, showcase }: { value: number; reduced: boolean; showcase: boolean }) {
  const counter = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const target = counter.current;
    if (!target || reduced || value === 0) return;
    let frame = 0;
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watcher.disconnect();
      const started = performance.now();
      function count(time: number) {
        const progress = Math.max(0, Math.min(1, (time - started) / 1150));
        setShown(Math.round(value * (1 - Math.pow(1 - progress, 3))));
        if (progress < 1) frame = requestAnimationFrame(count);
      }
      frame = requestAnimationFrame(count);
    });
    watcher.observe(target);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, reduced]);
  return <div className="about-client-total" ref={counter}>
    <strong>
      <span aria-hidden="true">{clientNumber.format(reduced ? value : shown)}</span>
      <span className="about-sr-only">{clientNumber.format(value)}</span>
    </strong>
    <span>{showcase ? "Постоянных клиентов" : "Клиентов обслужили"}</span>
    <small>{showcase ? "Показатель учебной витрины" : "По завершённым визитам в системе"}</small>
  </div>;
}

function ReviewCard({ review, current }: { review: ReviewSlide; current: boolean }) {
  return <article className="about-review" aria-hidden={current ? undefined : true} inert={!current} data-current={current}>
    <div className="about-review-copy">
      <Stars rating={review.rating} />
      {review.text.length > 250 ? <details className="about-review-more">
        <summary>{review.text.slice(0, 185).replace(/\s+\S*$/, "")}… <span>Читать весь отзыв</span></summary>
        <p className="about-review-text">{review.text}</p>
      </details> : review.text && <p className="about-review-text">{review.text}</p>}
      <div className="about-review-author">
        <strong>{review.authorName}</strong>
        <p>{review.serviceName} · <time dateTime={review.createdAt}>{reviewDate.format(new Date(review.createdAt))}</time></p>
      </div>
    </div>
    {review.photoUrl && <a className="about-review-photo" href={review.photoUrl} target="_blank" rel="noreferrer">
      <img src={review.photoUrl} alt={`Фото к отзыву об услуге «${review.serviceName}»`} loading="lazy" decoding="async" />
    </a>}
  </article>;
}

function ReviewCarousel({ reviews, visible, reduced }: {
  reviews: ReviewSlide[]; visible: boolean; reduced: boolean
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(1);
  const [{ start, motion }, setPosition] = useState({ start: 0, motion: 0 });
  const [paused, setPaused] = useState(false);
  const [pointing, setPointing] = useState(false);
  const [focused, setFocused] = useState(false);
  const count = Math.min(capacity, reviews.length);
  const hasMore = reviews.length > count;
  const rotating = hasMore && visible && !reduced && !paused && !pointing && !focused;
  const index = ((start % reviews.length) + reviews.length) % reviews.length;
  const first = hasMore ? start - 1 : 0;
  const slides = Array.from({ length: count + (hasMore ? 2 : 0) }, (_, slot) => {
    const position = first + slot;
    const i = ((position % reviews.length) + reviews.length) % reviews.length;
    return { position, review: reviews[i], current: !hasMore || (slot > 0 && slot <= count) };
  });

  useLayoutEffect(() => {
    const target = viewport.current;
    if (!target) return;
    function measure(width: number) {
      setCapacity(width >= 1050 ? 4 : width >= 800 ? 3 : width >= 560 ? 2 : 1);
    }
    measure(target.clientWidth);
    const sizes = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
    sizes.observe(target);
    return () => sizes.disconnect();
  }, []);

  function advance(step: -1 | 1) {
    setPosition(current => current.motion ? current : reduced
      ? { start: current.start + step, motion: 0 } : { start: current.start, motion: step });
  }

  useEffect(() => {
    if (!rotating || motion) return;
    const timer = window.setTimeout(() => setPosition(current => current.motion ? current : { start: current.start, motion: 1 }), 6200);
    return () => window.clearTimeout(timer);
  }, [start, motion, rotating]);

  function settle(position: number, direction: number) {
    setPosition(current => current.start === position && current.motion === direction
      ? { start: current.start + direction, motion: 0 } : current);
  }

  useEffect(() => {
    if (!motion) return;
    const timer = window.setTimeout(() => settle(start, motion), reduced || !hasMore ? 0 : 490);
    return () => window.clearTimeout(timer);
  }, [start, motion, reduced, hasMore]);

  function releaseFocus(event: FocusEvent<HTMLElement>) {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocused(false);
  }

  return <section className="about-carousel" aria-label="Отзывы клиентов" aria-roledescription="карусель"
    onMouseEnter={() => setPointing(true)} onMouseLeave={() => setPointing(false)}
    onFocus={() => setFocused(true)} onBlur={releaseFocus}>
    {hasMore && <div className="about-carousel-controls">
      <button type="button" onClick={() => advance(-1)} aria-label="Предыдущий отзыв" aria-disabled={Boolean(motion)}>Предыдущий</button>
      <p aria-live={rotating ? "off" : "polite"}>{index + 1} из {reviews.length}</p>
      <button type="button" onClick={() => advance(1)} aria-label="Следующий отзыв" aria-disabled={Boolean(motion)}>Следующий</button>
      {!reduced && <button type="button" onClick={() => setPaused(value => !value)}>
        {paused ? "Возобновить показ" : "Пауза"}
      </button>}
    </div>}
    <div className="about-carousel-window" role="group" aria-label="Лента отзывов" ref={viewport} data-columns={count}>
      <div className="about-carousel-track" data-moving={Boolean(motion) && hasMore}
        style={{ "--about-review-columns": count, "--about-review-offset": hasMore ? 1 + motion : 0 } as CSSProperties}
        onTransitionEnd={event => {
          if (motion && event.currentTarget === event.target && event.propertyName === "transform") settle(start, motion);
        }}>
        {slides.map(({ position, review, current }) =>
          <ReviewCard key={position} review={review} current={current} />)}
      </div>
    </div>
  </section>;
}

export function AboutService({ viewer }: { viewer: Viewer | null }) {
  const { hash } = useLocation();
  const [feed, setFeed] = useState<ServiceReviewFeed>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [visible, setVisible] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const reviewSection = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(preference.matches);
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void api<ServiceReviewFeed>("service-reviews", { signal: controller.signal }).then(setFeed, problem => {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Отзывы временно недоступны.");
    });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    const target = reviewSection.current;
    if (!target) return;
    const watcher = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) setRevealed(true);
    }, { threshold: 0.1 });
    watcher.observe(target);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    if (hash !== "#ostavit-otzyv" && hash !== "#otzyvy") return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, feed]);

  const shownRating = feed?.rating ?? null;
  const reviews = feed?.reviews.map(review => ({
    ...review, photoUrl: review.hasPhoto ? `/api/service-reviews/${review.id}/photo` : undefined
  }));

  return <div className="about-service">
    <ServiceGallery reduced={reduced} />
    <section className="about-reviews garage-shell" id="otzyvy" aria-labelledby="about-reviews-title">
      <h2 id="about-reviews-title">Отзывы о сервисе</h2>
      <p className="about-review-context">В ленте учебного проекта есть примеры отзывов.</p>
      {feed ? <div className="about-review-metrics">
        <div className="about-rating">
          <Stars rating={shownRating} />
          <strong aria-hidden="true">{shownRating === null ? "—" : `${reviewNumber.format(shownRating)} из 5`}</strong>
          <span>{feed.reviewCount ? `Опубликовано отзывов: ${clientNumber.format(feed.reviewCount)}` : "Пока нет оценок"}</span>
        </div>
        <AnimatedClients value={feed.showcaseClientCount ?? feed.servicedClients} reduced={reduced}
          showcase={feed.showcaseClientCount !== undefined} />
      </div> : !error && <p role="status">Загружаем оценку сервиса…</p>}
      <div className="about-review-content" ref={reviewSection} data-revealed={revealed}>
        {error ? <div className="about-review-empty">
          <p role="alert">{error}</p>
          <button type="button" onClick={() => { setError(""); setRetry(current => current + 1); }}>Повторить загрузку</button>
        </div> : reviews && (reviews.length ? <ReviewCarousel reviews={reviews} visible={visible} reduced={reduced} /> :
          <div className="about-review-empty"><p>Пока нет опубликованных отзывов.</p><a href="#ostavit-otzyv">Оставить отзыв</a></div>)}
      </div>
    </section>
    {!pagesDemo && <ReviewPage key={viewer?.id ?? "guest"} viewer={viewer} embedded />}
  </div>;
}
