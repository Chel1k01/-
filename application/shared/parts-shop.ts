import { referencePartPhotoLabels } from "./parts-photo-references";

export const shopCategories = {
  filters: "Фильтры", ignition: "Зажигание", brakes: "Тормозная система",
  suspension: "Подвеска", electrical: "Электрика", other: "Прочее"
} as const;
export const shopPhotoSets = {
  "oil-filter": "Масляный фильтр", "air-filter": "Воздушный фильтр", "cabin-filter": "Фильтр салона",
  "spark-plug": "Свеча зажигания", "brake-pads": "Тормозные колодки", "brake-disc": "Тормозной диск",
  suspension: "Стойка стабилизатора", sensor: "Датчик скорости колеса", wiper: "Щётка стеклоочистителя",
  "timing-chain": "Цепь ГРМ", "wheel-hub": "Ступица колеса",
  ...referencePartPhotoLabels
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
export const shopVehicleVariants = {
  "sportage-sl-d4ha-4wd-mt": "III SL · 2.0 CRDi (D4HA) · 4WD · МКПП",
  "sportage-sl-d4ha-4wd-at": "III SL · 2.0 CRDi (D4HA) · 4WD · АКПП",
  "sportage-sl-d4ha-2wd": "III SL · 2.0 CRDi (D4HA) · 2WD",
  "rio-qb-g4fa": "III QB · 1.4 MPI (G4FA)",
  "rio-qb-g4fc": "III QB · 1.6 MPI (G4FC)",
  "rio-fb-g4lc": "IV FB · 1.4 MPI (G4LC)",
  "rio-fb-g4fg": "IV FB · 1.6 MPI (G4FG)",
  "rio-sc-gamma-ii": "IV SC · 1.6 MPI (Gamma II)"
} as const;
export type ShopVehicleVariant = keyof typeof shopVehicleVariants;
export function isShopVehicleVariant(value: unknown): value is ShopVehicleVariant {
  return typeof value === "string" && Object.hasOwn(shopVehicleVariants, value);
}
export type ShopVehicle = { make: ShopMake; model: string; year: number | null; vin: string | null; variant?: ShopVehicleVariant };
export type SavedShopVehicle = ShopVehicle & { id: number };
export type ShopVinLookup = {
  vehicle: Omit<ShopVehicle, "vin" | "year"> & { year: number; id?: number };
  source: "garage" | "type-approval" | "vpic";
};
export type ShopFit = { make: ShopMake; model: string; fromYear: number | null; toYear: number | null; note: string;
  verificationRequired?: boolean; variant?: ShopVehicleVariant };
export type ShopOffer = {
  id: number; supplier: ShopReference; price: number; compareAtPrice: number | null; stock: number; deliveryDays: number; active: boolean;
};
export type ShopEstimatePrice = { id: string; name: string; price: number; active: boolean };
export type ShopPart = {
  id: number; name: string; article: string; brand: ShopBrand; category: ShopCategory;
  origin: "ORIGINAL" | "ANALOG"; estimatePrice?: ShopEstimatePrice | null;
  description: string; active: boolean; demo: boolean; photoSet: string | null; fits: ShopFit[]; offers: ShopOffer[]; analogIds: number[];
  photos?: { url: string }[];
};
export const shopPageSize = 100;
export const shopAdminPageSize = 40;
export type ShopPartPage = { parts: ShopPart[]; page: number; total: number };
export type ShopCatalog = ShopPartPage & {
  brands: ShopBrand[]; pickupPoints: ShopPickup[]; models: Record<ShopMake, string[]>;
};
export type ShopPartDetails = { part: ShopPart; alternatives: ShopPart[] };
export type ShopAdmin = ShopPartPage & { brands: ShopBrand[]; pickupPoints: ShopPickup[]; suppliers: ShopSupplier[] };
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
  const models = fits.filter(fit => fit.make === vehicle.make && fit.model.toLowerCase() === vehicle.model.trim().toLowerCase() &&
    (!fit.variant || !vehicle.variant || fit.variant === vehicle.variant));
  if (!models.length) return "MISMATCH";
  const matches = models.filter(fit => vehicle.year === null ? fit.fromYear === null && fit.toYear === null :
    (fit.fromYear === null || vehicle.year >= fit.fromYear) && (fit.toYear === null || vehicle.year <= fit.toYear));
  if (matches.length) return matches.some(fit => !fit.verificationRequired && (!fit.variant || fit.variant === vehicle.variant)) ? "MATCH" : "CHECK";
  return vehicle.year === null ? "CHECK" : "MISMATCH";
}

export function normalizeShopArticle(value: string) {
  const trimmed = value.trim();
  return /^[a-z\d .\/-]+$/i.test(trimmed) ? trimmed.toLowerCase().replace(/[^a-z\d]/g, "") : "";
}
