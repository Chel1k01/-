import { useEffect, useState } from "react";
import { shopPhotoSets, type ShopPart } from "../shared/parts-shop";
import { referencePartPhotos, type PartPhotoReference } from "../shared/parts-photo-references";
import { publicAsset } from "./pages-mode";

const originalSets: Record<string, string> = {
  "AC-1014": "oil-filter", "AC-1020": "air-filter", "AC-1025": "cabin-filter",
  "AC-2016": "spark-plug", "AC-3020": "brake-pads", "AC-3075": "brake-disc"
};
const legacyCredits = {
  "timing-chain": {
    author: "Logansenf", example: "Toyota Camry",
    source: "https://commons.wikimedia.org/wiki/File:Timing_Chain.jpg",
    license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "wheel-hub": {
    author: "Cschirp", example: "Opel Vectra C",
    source: "https://commons.wikimedia.org/wiki/File:Wheel_hub_assembly.jpg",
    license: "CC BY 3.0", licenseUrl: "https://creativecommons.org/licenses/by/3.0/"
  }
} as const;
type PhotoCredit = (typeof legacyCredits)[keyof typeof legacyCredits] | PartPhotoReference;

function sources(part: ShopPart) {
  if (part.photos?.length) return { urls: part.photos.map(photo => photo.url), name: part.name };
  const choice = part.photoSet || originalSets[part.article];
  if (!choice || !Object.hasOwn(shopPhotoSets, choice)) return { urls: [], name: part.name };
  const type = choice as keyof typeof shopPhotoSets;
  const reference = Object.hasOwn(referencePartPhotos, type) ? referencePartPhotos[type] : undefined;
  if (reference) return {
    urls: [publicAsset(`/images/shop/reference/${reference.file}`)],
    name: reference.label, illustration: true, credit: reference
  };
  const credit = Object.hasOwn(legacyCredits, type) ? legacyCredits[type as keyof typeof legacyCredits] : undefined;
  const urls = credit ? [publicAsset(`/images/shop/${type}.jpg`)] :
    [1, 2, 3].map(position => publicAsset(`/images/shop/${type}-${position}.webp`));
  return { urls, name: shopPhotoSets[type], illustration: true, credit };
}

export function ProductPhotos({ part, hovered, zones = false }: { part: ShopPart; hovered?: boolean; zones?: boolean }) {
  const photo = sources(part);
  return <PhotoGallery key={JSON.stringify([part.id, photo.urls])} {...photo} hovered={hovered} zones={zones} />;
}

function PhotoGallery({ name, urls, illustration, credit, hovered, zones }: {
  name: string; urls: string[]; illustration?: boolean; credit?: PhotoCredit; hovered?: boolean; zones: boolean;
}) {
  const [position, setPosition] = useState(0);
  const [pointer, setPointer] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const playing = hovered ?? pointer;
  const available = urls.filter(url => !failed.includes(url));
  const frameCount = available.length;
  const current = position < frameCount ? position : 0;
  const currentSource = available[current];

  useEffect(() => {
    if (frameCount < 2 || !playing || zones) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!reduced.matches) setPosition(current => (current + 1) % frameCount);
    }, 1150);
    return () => window.clearInterval(timer);
  }, [frameCount, playing, zones]);

  useEffect(() => {
    if (!zones) return;
    for (const url of urls.slice(1)) {
      const photo = new Image();
      photo.fetchPriority = "low";
      photo.referrerPolicy = "no-referrer";
      photo.src = url;
    }
  }, [urls, zones]);

  if (!currentSource) return <div className="shop-product-no-photo">
    <span className="shop-product-no-photo-gear" aria-hidden="true">⚙︎</span>
    <span>Фото товара пока недоступно</span>
  </div>;
  return <figure className="shop-product-photos" data-frame={current + 1} data-zones={zones || undefined}
    data-reference={credit ? true : undefined}
    aria-label={(credit ? "Фото похожей детали: " : illustration ? "Иллюстрация типа детали: " : "Фото: ") + name}
    onPointerEnter={event => { if (!zones && event.pointerType !== "touch") setPointer(true); }}
    onPointerMove={zones && frameCount > 1 ? event => {
      if (event.pointerType === "touch" || (event.target instanceof Element && event.target.closest(".shop-photo-steps"))) return;
      const { left, width } = event.currentTarget.getBoundingClientRect();
      const zone = Math.floor((event.clientX - left) / width * frameCount);
      setPosition(Math.min(frameCount - 1, Math.max(0, zone)));
    } : undefined}
    onPointerLeave={() => setPointer(false)}>
    <img key={currentSource} src={currentSource} referrerPolicy="no-referrer"
      width={640} height={426} loading={zones || playing || current > 0 ? "eager" : "lazy"} decoding="async"
      onError={() => setFailed(previous => [...previous, currentSource])} alt={frameCount > 1 ? name + ", ракурс " + (current + 1) : name} />
    {illustration && <figcaption>
      {credit ? <>Фото похожей детали{ "example" in credit && ` · ${credit.example}`}
        {" · "}<a href={credit.source} target="_blank" rel="noreferrer">{credit.author}</a>
        {" · "}<a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a> · уменьшено</>
        : "Иллюстрация типа детали"}
    </figcaption>}
    {frameCount > 1 && <div className="shop-photo-steps" aria-label="Ракурс детали">
      {Array.from({ length: frameCount }, (_, index) => <button key={index} type="button"
        aria-label={"Ракурс " + (index + 1)} aria-pressed={index === current}
        onClick={() => setPosition(index)}><span aria-hidden="true" /></button>)}
    </div>}
  </figure>;
}

