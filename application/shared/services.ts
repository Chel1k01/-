import type { ShopOrder } from "./parts-shop";
import type { CrmSectionId } from "./crm-access";

export type PriceKind = "WORK" | "PART";

export interface PriceEntry {
  id: string;
  kind: PriceKind;
  name: string;
  slug: string | null;
  description: string;
  price: number;
  active: boolean;
}

export const serviceCategoryLabels = {
  MAINTENANCE: "Техобслуживание", DIAGNOSTICS: "Диагностика", REPAIR: "Ремонт",
  TIRES: "Шиномонтаж", WASH: "Детейлинг", BODY: "Кузовные работы", OTHER: "Другие услуги"
} as const;

export type ServiceCategory = keyof typeof serviceCategoryLabels;

export interface PublicService extends PriceEntry {
  category: ServiceCategory;
  workPrice: number;
  partsPrice: number;
  durationMinutes: number | null;
  demoPrice: boolean;
}

export interface RequestedService {
  id: string;
  name: string;
  workPrice: number;
  partsPrice: number;
  durationMinutes: number | null;
}

export function bookingServiceName(primary: string, requested: readonly Pick<RequestedService, "name">[]) {
  return requested.length ? requested.map(item => item.name).join(", ") : primary;
}

export const weekdays = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

export type WorkHours = { start: number; end: number };
export type WorkWeek = (WorkHours | null)[];

export function hourLabel(hour: number) {
  return `${String(hour).padStart(2, "0")}:00`;
}

export interface ServicePost {
  id: string;
  name: string;
  active: boolean;
}

export interface ServicePostSettings extends ServicePost {
  profile: string;
  mechanics: { id: number; name: string; available: boolean }[];
  week: WorkWeek | null;
}

export interface ServicePostCalendar extends ServicePost {
  profile: string;
  hours: string[];
  mechanicIds: number[];
}
export const stages = {
  NEW: "Новая", CONFIRMED: "Подтверждена", ASSIGNED: "Назначена", DIAGNOSIS: "Диагностика",
  APPROVAL: "На согласовании", ESTIMATE_REJECTED: "Смета отклонена", WAITING_PARTS: "Ожидает запчасти",
  WAITING_REPAIR: "Ожидает ремонта", IN_WORK: "В работе",
  READY: "Готова", PAID: "Оплачена", CLOSED: "Закрыта"
};

export interface Supplier {
  id: number;
  name: string;
  contact: string | null;
  active: boolean;
}

export interface OrderItem {
  id: number;
  kind: "WORK" | "PART";
  title: string;
  unitPrice: number;
  quantity: number;
}

export const paymentMethodLabels = { CASH: "Наличные", CARD: "Карта через терминал" } as const;
export type PaymentMethod = keyof typeof paymentMethodLabels;
export const paymentCorrectionReasonLimit = 500;

export interface PaymentDetails {
  amount: number;
  method: PaymentMethod;
  paidAt: string;
}

export interface FulfillmentDetails {
  car: string;
  day: string;
  time: string;
  items: OrderItem[];
  total: number;
  outstanding: OrderItem[];
  orders: {
    id: number;
    stage: "CREATED" | "SENT" | "RECEIVED";
    supplier: Supplier;
    items: OrderItem[];
  }[];
  payment: PaymentDetails | null;
  paymentRevision?: number;
}

export interface Booking {
  id: number;
  service: string;
  serviceName: string;
  requestedServices?: RequestedService[];
  car: string;
  day: string;
  time: string;
  cancelled: boolean;
  stage: keyof typeof stages;
  vehicleId: number | null;
  scheduleVersion: number;
}

export const movableStages: Booking["stage"][] = ["NEW", "CONFIRMED", "ASSIGNED"];

export interface VisitSlot {
  day: string;
  time: string;
}

export interface DaySlots {
  hours: string[];
  times: string[];
}

export interface VisitChange {
  id: number;
  fromDay: string;
  fromTime: string;
  toDay: string;
  toTime: string;
  reason: string;
}

export const bookingChannels = { ONLINE: "Онлайн", PHONE: "Телефон", MESSENGER: "Мессенджер", IN_PERSON: "Лично" };

export interface VehicleCard {
  id: number;
  make: string;
  model: string;
  plate: string | null;
  vin: string | null;
  mileage: number | null;
}

export interface CustomerCard {
  id: number;
  name: string;
  phone: string | null;
  vehicles: VehicleCard[];
}

export interface DirectoryVehicle extends VehicleCard {
  year: number | null;
  bookingCount: number;
}

export interface DirectoryCustomer extends CustomerCard {
  vehicles: DirectoryVehicle[];
  bookingCount: number;
}

export interface CustomerDirectoryPage {
  customers: DirectoryCustomer[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CustomerDirectoryDetail extends DirectoryCustomer {
  bookings: {
    id: number; vehicleId: number | null; car: string; day: string; time: string;
    serviceName: string; stage: keyof typeof stages; cancelled: boolean;
  }[];
  shopOrders: Pick<ShopOrder, "id" | "status" | "method" | "total" | "createdAt" | "managerNote" | "items" | "history">[];
}

export interface VehicleHistory {
  vehicle: VehicleCard;
  visits: { id: number; day: string; service: string; serviceName: string; works: string[] }[];
}

export const roleLabels = {
  CLIENT: "Клиент",
  RECEPTIONIST: "Мастер-приёмщик",
  MECHANIC: "Механик",
  ADMIN: "Администратор"
};
export type Role = keyof typeof roleLabels;
export type StaffRole = Exclude<Role, "CLIENT">;
export const staffRoles = ["RECEPTIONIST", "MECHANIC", "ADMIN"] as const;

export interface Viewer {
  id: number;
  name: string;
  role: Role;
  roles: Role[];
  crmSections?: CrmSectionId[];
  customRoleName?: string;
  adminTotpRequired?: boolean;
}

export interface StaffAccount {
  id: number;
  email: string;
  name: string;
  role: StaffRole;
  roles: StaffRole[];
  active: boolean;
  passportSeries: string | null;
  passportNumber: string | null;
  contractNumber: string | null;
  contractStart: string | null;
  contractEnd: string | null;
  crmCustomRoleId: number | null;
}

export interface ChatMessage {
  id: number;
  text: string;
  createdAt: string;
  senderName: string;
  senderRole: Viewer["role"];
  sentByMe: boolean;
  photos: { id: number }[];
}

export interface NotificationEntry {
  id: number;
  bookingId: number;
  kind: "STATUS" | "ASSIGNMENT" | "UNASSIGNED" | "CHAT" | "REMINDER_DAY" | "REMINDER_HOURS" | "RESCHEDULED";
  stage: Booking["stage"] | null;
  visitDay: string | null;
  visitTime: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface JournalBooking extends Booking {
  customer: string;
  phone: string;
  comment: string;
  post: string | null;
  postId: string | null;
  mechanic: { id: number; name: string } | null;
  chatAvailable: boolean;
  cancellable?: boolean;
  channel: keyof typeof bookingChannels;
}

export interface CalendarData {
  day: string;
  hours: string[];
  posts: ServicePostCalendar[];
  entries: (Booking & { post: string | null; postId: string | null; mechanic: { id: number; name: string } | null })[];
  mechanics: { id: number; name: string }[];
}

export interface ReportData {
  from: string;
  to: string;
  visits: number;
  revenue: number;
  payments: number;
  byService: { label: string; count: number }[];
  byStage: { label: string; count: number }[];
  byPost: { label: string; hours: number; capacity: number }[];
  byMechanic: { label: string; hours: number }[];
  activity: { id: number; label: string; role: Role; events: number; hours: number; completed: number }[];
  timeline: { day: string; visits: number; revenue: number; reviews: number }[];
  reviews: { count: number; rating: number | null };
  cancellations: { id: number; day: string; service: string; reason: string | null }[];
}

export interface EstimateItem {
  id: number;
  kind: "WORK" | "PART";
  title: string;
  unitPrice: number;
  quantity: number;
  approved: boolean | null;
  decidedAt: string | null;
  decidedBy: { name: string } | null;
}

export interface EstimateDetails {
  diagnosis: string | null;
  photos: { id: number }[];
  estimates: { id: number; additional: boolean; createdAt: string; resolvedAt: string | null; items: EstimateItem[] }[];
}
