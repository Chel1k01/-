import type { StaffRole, Viewer } from "./services";

const desk = ["ADMIN", "RECEPTIONIST"] as const;
const admin = ["ADMIN"] as const;
const allStaff = ["ADMIN", "RECEPTIONIST", "MECHANIC"] as const;

export const crmGroups = { parts: "Автозапчасти", service: "Сервис", customerWork: "Работа с клиентами", administration: "Администрирование" } as const;

export const crmSections = {
  shopOrders: { path: "/magazin-crm/zakazy/", title: "Заказы запчастей", group: "parts", defaults: desk },
  shopParts: { path: "/magazin-crm/zapchasti/", title: "Запчасти и предложения", group: "parts", defaults: admin },
  shopSuppliers: { path: "/magazin-crm/postavshchiki/", title: "Поставщики", group: "parts", defaults: admin },
  shopBrands: { path: "/magazin-crm/brendy/", title: "Бренды деталей", group: "parts", defaults: admin },
  shopPickups: { path: "/magazin-crm/punkty-vydachi/", title: "Пункты выдачи", group: "parts", defaults: admin },
  journal: { path: "/zhurnal/", title: "Заявки", group: "service", defaults: allStaff },
  manualBooking: { path: "/ruchnaya-zapis/", title: "Ручная запись", group: "service", defaults: ["RECEPTIONIST"] },
  customers: { path: "/klienty/", title: "Клиенты", group: "customerWork", defaults: desk },
  calendar: { path: "/kalendar/", title: "Календарь постов", group: "service", defaults: admin },
  priceList: { path: "/prays-list/", title: "Прайс-лист", group: "service", defaults: admin },
  posts: { path: "/posty/", title: "Посты", group: "service", defaults: admin },
  schedule: { path: "/grafik-raboty/", title: "График работы", group: "service", defaults: admin },
  questions: { path: "/voprosy-klientov/", title: "Вопросы клиентов", group: "customerWork", defaults: desk },
  reviews: { path: "/otzyvy-klientov/", title: "Отзывы клиентов", group: "customerWork", defaults: desk },
  reports: { path: "/otchety/", title: "Отчёты", group: "administration", defaults: admin },
  staff: { path: "/sotrudniki/", title: "Сотрудники", group: "administration", defaults: admin },
  instructions: { path: "/instruktsii/", title: "Инструкции", group: "administration", defaults: ["ADMIN", "MECHANIC"] },
  audit: { path: "/zhurnal-deystviy/", title: "Журнал действий", group: "administration", defaults: ["ADMIN", "MECHANIC"] },
  import: { path: "/import/", title: "Импорт клиентов", group: "administration", defaults: admin }
} as const satisfies Record<string, { path: string; title: string; group: keyof typeof crmGroups; defaults: readonly StaffRole[] }>;

export type CrmSectionId = keyof typeof crmSections;
export const crmSectionIds = Object.keys(crmSections) as CrmSectionId[];
export const roleAccessPath = "/prava-roley/";
export const shopCrmSections = {
  orders: "shopOrders", parts: "shopParts", suppliers: "shopSuppliers", brands: "shopBrands", places: "shopPickups"
} as const satisfies Record<string, CrmSectionId>;

export function isCrmSection(value: unknown): value is CrmSectionId {
  return typeof value === "string" && Object.hasOwn(crmSections, value);
}

export function defaultCrmSections(role: StaffRole) {
  return crmSectionIds.filter(id => (crmSections[id].defaults as readonly StaffRole[]).includes(role));
}

export function hasCrmSection(viewer: Viewer | null, section: CrmSectionId) {
  return Boolean(viewer && viewer.role !== "CLIENT" &&
    (viewer.crmSections ?? defaultCrmSections(viewer.role)).includes(section));
}

export function crmStartPath(viewer: Viewer) {
  if (viewer.role === "CLIENT") return "/kabinet/";
  if (hasCrmSection(viewer, "journal")) return crmSections.journal.path;
  const first = crmSectionIds.find(section => hasCrmSection(viewer, section));
  return first ? crmSections[first].path : viewer.role === "ADMIN" ? roleAccessPath : crmSections.journal.path;
}

export type CrmRoleAccess = { role: StaffRole; sections: CrmSectionId[]; version: number };
export type CustomRoleBase = Exclude<StaffRole, "ADMIN">;
export type CrmCustomRole = { id: number; name: string; base: CustomRoleBase; sections: CrmSectionId[]; version: number };
