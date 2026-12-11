export const shopCategories = {
  filters: "Фильтры", ignition: "Зажигание", brakes: "Тормозная система",
  suspension: "Подвеска", electrical: "Электрика", other: "Прочее"
} as const;
export const shopPhotoSets = {
  "oil-filter": "Масляный фильтр", "air-filter": "Воздушный фильтр", "cabin-filter": "Фильтр салона",
  "spark-plug": "Свеча зажигания", "brake-pads": "Тормозные колодки", "brake-disc": "Тормозной диск",
  suspension: "Стойка стабилизатора", sensor: "Датчик скорости колеса", wiper: "Щётка стеклоочистителя"
} as const;
export const shopMakes = ["Hyundai", "Kia"] as const;
export type ShopMake = typeof shopMakes[number];
export type ShopCategory = keyof typeof shopCategories;
export type ShopFitStatus = "MATCH" | "CHECK" | "MISMATCH";
export const shopFitLabels: Record<ShopFitStatus, string> = {
  MATCH: "Подходит по данным каталога", CHECK: "Требуется проверка", MISMATCH: "Не подходит по данным каталога"
};
export const shopStatuses = {
  NEW: "Новый", CHECKING: "Уточнение подбора", CONFIRMED: "Подтверждён",
  READY: "Готов к получению", COMPLETED: "Выдан", CANCELLED: "Отменён"
} as const;
export type ShopStatus = keyof typeof shopStatuses;
export const shopTransitions: Record<ShopStatus, readonly ShopStatus[]> = {
  NEW: ["CHECKING", "CONFIRMED", "CANCELLED"],
  CHECKING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CHECKING", "READY", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"], COMPLETED: [], CANCELLED: []
};
export type ShopMethod = "PICKUP" | "DELIVERY";
export type ShopReference = { id: number; name: string; active: boolean };
export type ShopBrand = ShopReference & { original: boolean };
export type ShopSupplier = ShopReference & {
  contact: string | null; address: string | null; director: string | null; taxId: string | null;
  contractNumber: string | null; contractStart: string | null; contractEnd: string | null;
};
export type ShopPickup = ShopReference & { address: string };
export type ShopVehicle = { make: ShopMake; model: string; year: number | null; vin: string | null };
export type SavedShopVehicle = ShopVehicle & { id: number };
export type ShopFit = { make: ShopMake; model: string; fromYear: number | null; toYear: number | null; note: string };
export type ShopOffer = {
  id: number; supplier: ShopReference; price: number; compareAtPrice: number | null; stock: number; deliveryDays: number; active: boolean;
};
export type ShopEstimatePrice = { id: string; name: string; price: number; active: boolean };
export type ShopPart = {
  id: number; name: string; article: string; brand: ShopBrand; category: ShopCategory;
  origin: "ORIGINAL" | "ANALOG"; estimatePrice?: ShopEstimatePrice | null;
  description: string; active: boolean; demo: boolean; photoSet: string | null; fits: ShopFit[]; offers: ShopOffer[]; analogIds: number[];
};
export type ShopCatalog = { parts: ShopPart[]; alternativeParts: ShopPart[]; brands: ShopBrand[]; pickupPoints: ShopPickup[] };
export type ShopAdmin = ShopCatalog & { suppliers: ShopSupplier[] };
export type ShopOrderItem = {
  id: number; name: string; article: string; brand: string; supplier: string;
  unitPrice: number; quantity: number; deliveryDays: number; compatibility: ShopFitStatus;
};
export type ShopOrder = {
  id: number; revision: number; status: ShopStatus; method: ShopMethod; name: string; phone: string;
  pickup: string | null; address: string | null; vehicle: ShopVehicle | null; note: string;
  managerNote: string; total: number; createdAt: string; updatedAt: string; items: ShopOrderItem[];
  history: { status: ShopStatus; at: string; note: string }[];
};

export function shopFit(fits: ShopFit[], vehicle: ShopVehicle | null): ShopFitStatus {
  if (!vehicle || !fits.length) return "CHECK";
  const models = fits.filter(fit => fit.make === vehicle.make && fit.model.toLowerCase() === vehicle.model.trim().toLowerCase());
  if (!models.length) return "MISMATCH";
  if (models.some(fit => vehicle.year === null ? fit.fromYear === null && fit.toYear === null :
    (fit.fromYear === null || vehicle.year >= fit.fromYear) && (fit.toYear === null || vehicle.year <= fit.toYear))) return "MATCH";
  return vehicle.year === null ? "CHECK" : "MISMATCH";
}
