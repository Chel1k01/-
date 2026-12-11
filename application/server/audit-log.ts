import type { Account, AuditAction, Prisma } from "@prisma/client";
import type { AuditDetails } from "../shared/admin";

export type AuditActor = Pick<Account, "id" | "name" | "role">;

export function recordAudit(tx: Prisma.TransactionClient, actor: AuditActor | null, action: AuditAction,
  subject?: { bookingId?: number; referenceId?: number; details?: AuditDetails }) {
  return tx.auditEvent.create({
    data: {
      action, actorId: actor?.id, actorName: actor?.name, actorRole: actor?.role,
      bookingId: subject?.bookingId, referenceId: subject?.referenceId, details: subject?.details && { ...subject.details }
    },
    select: { id: true }
  });
}
