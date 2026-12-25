import type { Prisma } from "@prisma/client";

interface AuditParams {
  actorType: "USER" | "SYSTEM" | "CUSTOMER";
  actorId?: string;
  action: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
}

/**
 * Helper untuk menulis Audit Log.
 * Wajib dipanggil di dalam prisma.$transaction agar atomik dengan mutasinya.
 */
export async function writeAudit(
  tx: Prisma.TransactionClient | typeof import("@/lib/prisma").prisma,
  { actorType, actorId, action, entityId, before, after }: AuditParams
) {
  await tx.auditLog.create({
    data: {
      actorType,
      actorId,
      action,
      entityId,
      // Casting ke Prisma.InputJsonValue agar aman dari error type
      before: before ? JSON.parse(JSON.stringify(before)) : undefined,
      after: after ? JSON.parse(JSON.stringify(after)) : undefined,
    },
  });
}
