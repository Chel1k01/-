BEGIN;

CREATE TYPE "AuditAction" AS ENUM (
    'LOGIN', 'LOGIN_REJECTED', 'REGISTER', 'ROLE_SWITCH',
    'BOOKING_CREATED', 'BOOKING_CONFIRMED', 'BOOKING_ASSIGNED', 'DIAGNOSIS_STARTED',
    'BOOKING_RESCHEDULED', 'BOOKING_CANCELLED', 'ESTIMATE_SENT', 'ESTIMATE_DECIDED',
    'WORK_ORDER_CREATED', 'WORK_ORDER_UPDATED', 'PART_ORDER_CREATED', 'PART_ORDER_SENT',
    'PART_ORDER_RECEIVED', 'WORK_FINISHED', 'PAYMENT_RECORDED', 'BOOKING_CLOSED', 'CUSTOMER_IMPORT'
);

CREATE TABLE "AuditEvent" (
    "id" SERIAL PRIMARY KEY,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" "AuditAction" NOT NULL,
    "actorId" INTEGER REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "actorName" TEXT,
    "actorRole" "Role",
    "bookingId" INTEGER,
    "referenceId" INTEGER,
    "details" JSONB
);

CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");
CREATE INDEX "AuditEvent_action_id_idx" ON "AuditEvent"("action", "id");
CREATE INDEX "AuditEvent_bookingId_id_idx" ON "AuditEvent"("bookingId", "id");
CREATE INDEX "Customer_phone_idx" ON "Customer"("phone");

COMMIT;
