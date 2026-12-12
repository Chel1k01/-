import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { pagesDemo, publicAsset } from "./pages-mode";
import "./garage-journey.css";

const journeyStages = [
  {
    id: "request", label: "Заявка", title: "Подайте заявку", time: "Около 2 минут",
    description: "Выберите работы и удобное время. Добавьте контакты и данные автомобиля, чтобы мастер мог подготовиться к визиту.",
    link: "/zapis/", action: "Подать заявку", photo: "sorento-workshop", alt: "Kia Sorento в ремонтном боксе"
  },
  {
    id: "inspection", label: "Осмотр", title: "Осмотрим автомобиль", time: "Обычно 30–60 минут",
    description: "Мастер проверит автомобиль, укажет найденные неисправности и добавит смету в личный кабинет. Вы сможете согласовать нужные позиции.",
    link: "/kabinet/", action: "Результаты осмотра", photo: "journey-inspection", alt: "Механик осматривает Kia с диагностическим планшетом"
  },
  {
    id: "service", label: "Ремонт", title: "Выполним работы", time: "От 1 часа, по смете",
    description: "После согласования начнём ремонт. Текущий статус, обновления сметы и готовность автомобиля доступны в вашей заявке.",
    link: "/kabinet/", action: "Посмотреть прогресс", photo: "journey-service", alt: "Механик проверяет тормоза автомобиля на подъёмнике"
  },
  {
    id: "pickup", label: "Выдача", title: "Заберите автомобиль", time: "Около 15 минут",
    description: "Мастер расскажет, что сделали, и передаст заказ-наряд. После визита можно поделиться впечатлениями о работе сервиса.",
    link: "/otzyv/", action: "Оставить отзыв", photo: "journey-pickup", alt: "Мастер возвращает клиенту ключ от Kia"
  }
] as const;

const scrollMedia = "(min-width: 940px) and (min-height: 740px) and (prefers-reduced-motion: no-preference)";
const lastStage = journeyStages.length - 1;
const scrollDeadZone = 12;

function scrollRange(track: HTMLElement, panel: HTMLElement, runway: HTMLElement) {
  const pin = Number.parseFloat(getComputedStyle(panel).top);
  return { pin, distance: runway.offsetHeight, top: track.getBoundingClientRect().top };
}

export function GarageJourney({ canBook }: { canBook: boolean }) {
  const [activeStage, setActiveStage] = useState(0);
  const [picturesReady, setPicturesReady] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLElement>(null);
  const runway = useRef<HTMLDivElement>(null);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const stage = journeyStages[activeStage];

  useEffect(() => {
    const target = cards.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setPicturesReady(true);
      observer.disconnect();
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const timeline = track.current;
    const pinned = panel.current;
    const scrollSpace = runway.current;
    if (!timeline || !pinned || !scrollSpace) return;
    const media = window.matchMedia(scrollMedia);
    let frame = 0;
    function update() {
      frame = 0;
      if (!media.matches || !timeline || !pinned || !scrollSpace) return;
      const { pin, distance, top } = scrollRange(timeline, pinned, scrollSpace);
      // Keep a selection made before entering or after leaving the pinned area.
      if (distance <= 0 || top > pin + 1 || top < pin - distance - 1) return;
      const position = Math.max(0, Math.min(lastStage, (pin - top) / distance * lastStage));
      const threshold = 0.5 + scrollDeadZone / (distance / lastStage);
      setActiveStage(current => Math.abs(position - current) > threshold ? Math.round(position) : current);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    media.addEventListener("change", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      media.removeEventListener("change", schedule);
    };
  }, []);

  function select(index: number) {
    setActiveStage(index);
    if (!track.current || !panel.current || !runway.current || !window.matchMedia(scrollMedia).matches) return;
    const { pin, distance, top } = scrollRange(track.current, panel.current, runway.current);
    if (distance <= 0) return;
    window.scrollTo({ top: window.scrollY + top - pin + distance * index / lastStage, behavior: "instant" });
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const targets: Record<string, number> = {
      ArrowDown: (index + 1) % journeyStages.length,
      ArrowUp: (index + lastStage) % journeyStages.length,
      Home: 0,
      End: lastStage
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    tabs.current[next]?.focus({ preventScroll: true });
  }

  return <section className="garage-journey" aria-labelledby="garage-visit-title">
    <div className="garage-shell garage-journey-track-wrap" ref={track}>
      <div className="garage-journey-inner" ref={panel}>
        <header className="garage-journey-title">
          <h2 id="garage-visit-title">От заявки до выезда</h2>
          <p>Выберите точку на маршруте, чтобы посмотреть этап и примерный срок.</p>
        </header>
        <div className="garage-journey-demo">
          <div className="garage-journey-rail" style={{ "--journey-step": activeStage } as CSSProperties}>
            <div className="garage-journey-track" aria-hidden="true">
              <div className="garage-journey-track-progress" />
              <img className="garage-journey-cursor" src={publicAsset("/images/kia-stinger-overhead.webp")} alt="" width="165" height="384" loading="lazy" decoding="async" />
            </div>
            <div className="garage-journey-navigation" role="tablist" aria-label="Этапы визита" aria-orientation="vertical">
              {journeyStages.map((item, index) => <button type="button" role="tab" key={item.id} id={"garage-journey-tab-" + item.id}
                ref={element => { tabs.current[index] = element; }}
                aria-controls="garage-journey-current" aria-selected={index === activeStage} tabIndex={index === activeStage ? 0 : -1}
                onKeyDown={event => keyboard(event, index)} onClick={() => select(index)}>
                <span>{item.label}</span><i aria-hidden="true" />
              </button>)}
            </div>
          </div>
          <section className="garage-journey-card" id="garage-journey-current" ref={cards} role="tabpanel" aria-labelledby={"garage-journey-tab-" + stage.id}>
            {journeyStages.map((item, index) => {
              const current = index === activeStage;
              return <div className="garage-journey-card-content" key={item.id} data-current={current} aria-hidden={!current} inert={!current}>
                <figure>
                  {(current || picturesReady) && <picture>
                    {index === 0 && <source media="(max-width: 740px)" srcSet={publicAsset("/images/sorento-workshop-mobile.webp")} />}
                    <img src={publicAsset("/images/" + item.photo + ".webp")} alt={item.alt} width="960" height="640" loading="lazy"
                      decoding="async" fetchPriority={current ? "auto" : "low"} />
                  </picture>}
                  <figcaption>Иллюстрация</figcaption>
                </figure>
                <div className="garage-journey-copy">
                  <p className="garage-journey-duration">{item.time}</p>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  {!pagesDemo && <Link className="garage-journey-action" to={item.link}>{!canBook && index === 0 ? "Перейти к записи" : item.action}</Link>}
                </div>
              </div>;
            })}
          </section>
        </div>
      </div>
      <div className="garage-journey-scroll-space" ref={runway} aria-hidden="true" />
    </div>
  </section>;
}

