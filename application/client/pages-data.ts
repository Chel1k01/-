import { normalizeShopArticle, shopFit, shopPageSize, type ShopBrand, type ShopCatalog, type ShopCategory, type ShopPart, type ShopVehicle } from "../shared/parts-shop";
import type { ServiceReviewFeed } from "../shared/service-reviews";
import type { PublicService, ServiceCategory, WorkWeek } from "../shared/services";

// These fictional prices and samples are intentionally independent of any deployed database.
const serviceSamples: [string, string, ServiceCategory, number, number, number][] = [
  ["oil-change", "Замена масла и фильтра", "MAINTENANCE", 1800, 3400, 45],
  ["chassis-diagnostics", "Диагностика ходовой", "DIAGNOSTICS", 1500, 0, 30],
  ["wheel-tire-inspection", "Осмотр колёс и шин", "TIRES", 650, 0, 20],
  ["brake-pad-inspection", "Осмотр колодок", "DIAGNOSTICS", 750, 0, 25],
  ["brake-disc-inspection", "Проверка дисков и суппортов", "DIAGNOSTICS", 850, 0, 25],
  ["obd-scan", "Компьютерная диагностика", "DIAGNOSTICS", 1200, 0, 30],
  ["engine-wiring-check", "Проверка цепей двигателя", "DIAGNOSTICS", 1700, 0, 45],
  ["wheel-runout-check", "Проверка биения колёс", "TIRES", 900, 0, 30],
  ["battery-start-check", "Проверка аккумулятора и стартера", "DIAGNOSTICS", 900, 0, 25],
  ["steering-angles-check", "Проверка углов установки колёс", "TIRES", 2600, 0, 45],
  ["brakes", "Замена тормозных колодок", "REPAIR", 2500, 3400, 60],
  ["wash", "Мойка автомобиля", "WASH", 1600, 0, 45],
  ["detail-polish", "Полировка кузова", "WASH", 9500, 0, 180],
  ["detail-interior", "Химчистка салона", "WASH", 6500, 0, 150],
  ["body", "Локальный ремонт кузова", "BODY", 7500, 0, 180]
];

export const sampleServices: PublicService[] = serviceSamples.map(([id, name, category, workPrice, partsPrice, durationMinutes]) => ({
  id, kind: "WORK", name, slug: id, description: "", active: true, category,
  price: workPrice + partsPrice, workPrice, partsPrice, durationMinutes, demoPrice: true
}));

const original: ShopBrand = { id: 1, name: "Hyundai/Kia", active: true, original: true };
const replacement: ShopBrand = { id: 2, name: "MANN-FILTER", active: true, original: false };
const suppliers = [
  { id: 1, name: "Демо-поставщик А", active: true },
  { id: 2, name: "Демо-поставщик Б", active: true }
];
const partSamples: [string, string, string, ShopCategory, number, string?][] = [
  ["26300-35505", "oil-filter", "Масляный фильтр", "filters", 1050, "W 811/80"],
  ["28113-H8100", "air-filter", "Воздушный фильтр двигателя", "filters", 1740, "C 26 048"],
  ["97133-D1000", "cabin-filter", "Салонный фильтр", "filters", 1430, "CU 23 019"],
  ["18855-10061", "spark-plug", "Свеча зажигания для 1,6 MPI", "ignition", 680],
  ["58101-H5A25", "brake-pads", "Комплект передних тормозных колодок", "brakes", 4750],
  ["51712-C8000", "brake-disc", "Передний тормозной диск", "brakes", 3880]
];
const originals: ShopPart[] = partSamples.map(([article, photoSet, name, category, price, alternative], index) => ({
  id: index + 1, name, article, brand: original, category,
  origin: "ORIGINAL", description: "Артикул сверен по каталогу. Цена и наличие приведены для учебного магазина.",
  active: true, demo: false, photoSet, analogIds: alternative ? [101 + index] : [],
  fits: [
    { make: "Kia", model: "Rio", fromYear: 2017, toYear: index >= 4 ? 2020 : 2022, note: "Сверьте модификацию и номер детали.", verificationRequired: true },
    { make: "Hyundai", model: "Solaris", fromYear: 2017, toYear: index >= 3 ? 2020 : 2022, note: "Сверьте модификацию и номер детали.", verificationRequired: true }
  ],
  offers: suppliers.map((supplier, offer) => ({
    id: 100 + index * 2 + offer, supplier, price: price + offer * 180,
    compareAtPrice: index % 3 === 0 && !offer ? price + 250 : null,
    stock: 3 + offer, deliveryDays: offer + 1, active: true
  }))
}));
const alternatives: ShopPart[] = originals.flatMap((part, index) => {
  const article = partSamples[index][5];
  return article ? [{
    ...part, id: 101 + index, name: part.name, article, brand: replacement,
    origin: "ANALOG", analogIds: [], offers: [{ ...part.offers[0], id: 501 + index,
      price: Math.round(part.offers[0].price * 0.72), compareAtPrice: null }]
  }] : [];
});
export function sampleCatalog(path: string) {
  const [route, query] = path.split("?", 2);
  const params = new URLSearchParams(query);
  if (route.startsWith("shop/catalog/parts/")) {
    const part = [...originals, ...alternatives].find(part => part.id === Number(route.split("/").at(-1)));
    if (!part) return undefined;
    return { part, alternatives: alternatives.filter(candidate => part.analogIds.includes(candidate.id)) };
  }
  if (route !== "shop/catalog") return undefined;
  const q = params.get("q")?.trim().toLowerCase() ?? "";
  const article = normalizeShopArticle(q);
  const promo = params.get("promo") === "yes";
  const cars: ShopVehicle[] = JSON.parse(params.get("vehicles") ?? "[]");
  const filter = params.get("fit");
  const offers = (part: ShopPart) => part.offers.filter(offer => offer.stock > 0 &&
    (!promo || (offer.compareAtPrice ?? 0) > offer.price));
  const items = [...originals, ...alternatives.filter(part => normalizeShopArticle(part.article) === article)];
  const results = params.get("view") === "metadata" ? [] : items.filter(part => {
    if (q && !`${part.article} ${part.name} ${part.brand.name}`.toLowerCase().includes(q) &&
        !(article.length >= 3 && normalizeShopArticle(part.article).includes(article))) return false;
    if (params.get("category") && params.get("category") !== part.category) return false;
    if (params.get("brand") && params.get("brand") !== String(part.brand.id)) return false;
    if (promo && !offers(part).length) return false;
    return filter === "my" || filter === "yes" && cars.length
      ? cars.some(car => shopFit(part.fits, car) !== "MISMATCH") : true;
  });
  const sort = params.get("sort");
  if (sort === "name") results.sort((first, second) => first.name.localeCompare(second.name, "ru"));
  if (sort === "delivery" || sort === "price") {
    const key = sort === "delivery" ? "deliveryDays" : "price";
    const metric = (part: ShopPart) => Math.min(Infinity, ...offers(part).map(offer => offer[key]));
    results.sort((first, second) => metric(first) - metric(second) || first.name.localeCompare(second.name, "ru"));
  }
  return {
    parts: results.slice(0, shopPageSize), page: 1, total: results.length, brands: [original, replacement],
    pickupPoints: [], models: { Hyundai: ["Solaris"], Kia: ["Rio"] }
  } satisfies ShopCatalog;
}
const serviceReviews: ServiceReviewFeed = {
  rating: 5, reviewCount: 3, servicedClients: 0, showcaseClientCount: 3,
  reviews: [
    { id: 1, authorName: "Пример отзыва 1", serviceName: "Диагностика", rating: 5,
      text: "Мастер показал найденную неисправность и объяснил, какие работы войдут в смету.", hasPhoto: false, createdAt: "2026-12-01T10:00:00Z" },
    { id: 2, authorName: "Пример отзыва 2", serviceName: "Техобслуживание", rating: 5,
      text: "Удобно видеть отдельно стоимость работы и расходных материалов.", hasPhoto: false, createdAt: "2026-12-02T10:00:00Z" },
    { id: 3, authorName: "Пример отзыва 3", serviceName: "Детейлинг", rating: 5,
      text: "До начала работ объяснили, сколько времени займёт чистка салона.", hasPhoto: false, createdAt: "2026-12-03T10:00:00Z" }
  ]
};
const week: WorkWeek = Array.from({ length: 7 }, () => ({ start: 10, end: 22 }));

export const pagesData: Record<string, unknown> = {
  account: { account: null },
  services: sampleServices,
  "service-reviews": serviceReviews,
  "work-schedule": { week }
};
