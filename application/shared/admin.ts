import type { PaymentMethod, Role } from "./services";

export const auditLabels = {
  LOGIN: "Вход в систему",
  LOGIN_REJECTED: "Отклонённый вход",
  REGISTER: "Регистрация клиента",
  ROLE_SWITCH: "Смена рабочей роли",
  BOOKING_CREATED: "Создана заявка",
  BOOKING_CONFIRMED: "Подтверждена заявка",
  BOOKING_ASSIGNED: "Назначены механик и пост",
  DIAGNOSIS_STARTED: "Начата диагностика",
  BOOKING_RESCHEDULED: "Перенесён визит",
  BOOKING_CANCELLED: "Отменена заявка",
  ESTIMATE_SENT: "Отправлена смета",
  ESTIMATE_DECIDED: "Смета рассмотрена клиентом",
  WORK_ORDER_CREATED: "Сформирован заказ-наряд",
  WORK_ORDER_UPDATED: "Обновлён заказ-наряд",
  PART_ORDER_CREATED: "Создан заказ запчастей",
  PART_ORDER_SENT: "Заказ отправлен поставщику",
  PART_ORDER_RECEIVED: "Запчасти приняты",
  WORK_FINISHED: "Работы завершены",
  WORK_STARTED: "Работы начаты",
  PAYMENT_RECORDED: "Оплата зафиксирована",
  BOOKING_CLOSED: "Заявка закрыта",
  CUSTOMER_IMPORT: "Импорт клиентов и автомобилей"
};

export type AuditAction = keyof typeof auditLabels;

export interface ImportSummary {
  imported: number;
  skipped: number;
  customers: number;
  vehicles: number;
  errors: number;
}

export interface ImportReport extends ImportSummary {
  issues: { row: number; message: string }[];
}

export interface PaymentMethodChange {
  kind: "PAYMENT_METHOD";
  previous: PaymentMethod;
  current: PaymentMethod;
  reason: string;
}

export const customerDecisionSources = { PHONE: "По телефону", MESSENGER: "В мессенджере", IN_PERSON: "Лично" } as const;
export const customerDecisionReasonLimit = 500;

export interface CustomerEstimateDecision {
  kind: "CUSTOMER_ESTIMATE_DECISION";
  source: keyof typeof customerDecisionSources;
  reason: string;
}

export type AuditDetails = ImportSummary | PaymentMethodChange | CustomerEstimateDecision;

export interface AuditEntry {
  id: number;
  createdAt: string;
  action: AuditAction;
  actorName: string | null;
  actorRole: Role | null;
  bookingId: number | null;
  referenceId: number | null;
  details: AuditDetails | null;
}

export interface AuditPage {
  entries: AuditEntry[];
  nextBefore: number | null;
}

export const importMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const importMaxBytes = 1_048_576;
export const importMaxRows = 500;
