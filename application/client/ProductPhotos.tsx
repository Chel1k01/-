import { useEffect, useState } from "react";
import { shopPhotoSets, type ShopPart } from "../shared/parts-shop";
import { publicAsset } from "./pages-mode";

const originalSets: Record<string, string> = {
  "AC-1014": "oil-filter", "AC-1020": "air-filter", "AC-1025": "cabin-filter",
  "AC-2016": "spark-plug", "AC-3020": "brake-pads", "AC-3075": "brake-disc"
};
const frameCount = 3;

function photoSource(set: string, position: number) {
  return publicAsset("/images/shop/" + set + "-" + (position + 1) + ".webp");
}

function series(part: ShopPart) {
  const choice = part.photoSet || originalSets[part.article];
  return choice && Object.hasOwn(shopPhotoSets, choice) ? choice : undefined;
}

export function ProductPhotos({ part, hovered, zones = false }: { part: ShopPart; hovered?: boolean; zones?: boolean }) {
  const set = series(part);
  const [position, setPosition] = useState(0);
  const [pointer, setPointer] = useState(false);
  const [failed, setFailed] = useState(false);
  const playing = hovered ?? pointer;

  useEffect(() => {
    if (!set || !playing || failed || zones) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!reduced.matches) setPosition(current => (current + 1) % frameCount);
    }, 1150);
    return () => window.clearInterval(timer);
  }, [set, playing, failed, zones]);

  useEffect(() => {
    if (!set || !zones) return;
    for (let index = 1; index < frameCount; index++) {
      const photo = new Image();
      photo.fetchPriority = "low";
      photo.src = photoSource(set, index);
    }
  }, [set, zones]);

  if (!set || failed) return <div className="shop-product-no-photo">Фотографии появятся в каталоге позже</div>;
  return <figure className="shop-product-photos" data-frame={position + 1} data-zones={zones || undefined} aria-label={"Фото: " + part.name}
    onPointerEnter={event => { if (!zones && event.pointerType !== "touch") setPointer(true); }}
    onPointerMove={zones ? event => {
      if (event.pointerType === "touch" || (event.target instanceof Element && event.target.closest(".shop-photo-steps"))) return;
      const { left, width } = event.currentTarget.getBoundingClientRect();
      const zone = Math.floor((event.clientX - left) / width * frameCount);
      setPosition(Math.min(frameCount - 1, Math.max(0, zone)));
    } : undefined}
    onPointerLeave={() => setPointer(false)}>
    <img key={position} src={photoSource(set, position)}
      width={640} height={426} loading={zones || playing || position > 0 ? "eager" : "lazy"} decoding="async"
      onError={() => setFailed(true)} alt={part.name + ", ракурс " + (position + 1)} />
    <figcaption>Иллюстрации</figcaption>
    <div className="shop-photo-steps" aria-label="Ракурс детали">
      {Array.from({ length: frameCount }, (_, index) => <button key={index} type="button"
        aria-label={"Ракурс " + (index + 1)} aria-pressed={index === position}
        onClick={() => setPosition(index)}><span aria-hidden="true" /></button>)}
    </div>
  </figure>;
}

