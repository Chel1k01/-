import type { ShopBrand, ShopCatalog, ShopCategory, ShopPart } from "../shared/parts-shop";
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
const replacement: ShopBrand = { id: 2, name: "Учебный аналог", active: true, original: false };
const suppliers = [
  { id: 1, name: "Демо-поставщик А", active: true },
  { id: 2, name: "Демо-поставщик Б", active: true }
];
const partSamples: [string, string, ShopCategory, number][] = [
  ["oil-filter", "Фильтр масляный", "filters", 980],
  ["air-filter", "Фильтр воздушный", "filters", 1580],
  ["cabin-filter", "Фильтр салона", "filters", 1250],
  ["spark-plug", "Свеча зажигания", "ignition", 2200],
  ["brake-pads", "Колодки тормозные", "brakes", 4900],
  ["brake-disc", "Диск тормозной", "brakes", 5800],
  ["suspension", "Стойка стабилизатора", "suspension", 2350],
  ["sensor", "Датчик скорости колеса", "electrical", 4100],
  ["wiper", "Щётка стеклоочистителя", "other", 1750]
];
const originals: ShopPart[] = partSamples.map(([photoSet, name, category, price], index) => ({
  id: index + 1, name, article: "DEMO-" + (101 + index), brand: original, category,
  origin: "ORIGINAL", description: "Пример позиции для демонстрации каталога.",
  active: true, demo: true, photoSet, analogIds: [101 + index],
  fits: [
    { make: "Kia", model: "Rio", fromYear: 2017, toYear: 2022, note: "Учебные данные о применимости" },
    { make: "Hyundai", model: "Solaris", fromYear: 2017, toYear: 2022, note: "Учебные данные о применимости" }
  ],
  offers: suppliers.map((supplier, offer) => ({
    id: 100 + index * 2 + offer, supplier, price: price + offer * 180,
    compareAtPrice: index % 3 === 0 && !offer ? price + 250 : null,
    stock: 3 + offer, deliveryDays: offer + 1, active: true
  }))
}));
const alternatives: ShopPart[] = originals.map((part, index) => ({
  ...part, id: 101 + index, name: part.name + " (аналог)", article: "DEMO-A" + (101 + index), brand: replacement,
  origin: "ANALOG", analogIds: [], offers: [{ ...part.offers[0], id: 501 + index,
    price: Math.round(part.offers[0].price * 0.72), compareAtPrice: null }]
}));
const shopCatalog: ShopCatalog = { parts: originals, alternativeParts: alternatives, brands: [original, replacement], pickupPoints: [] };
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
  "shop/catalog": shopCatalog,
  "service-reviews": serviceReviews,
  "work-schedule": { week }
};
