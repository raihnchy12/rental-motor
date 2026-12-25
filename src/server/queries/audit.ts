import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { parseWIBToUTC } from "@/lib/utils";
import { requireRole } from "@/lib/auth-guard"; // Tambahan import

export interface AuditLogFilter {
  action?: string;
  entityId?: string;
  dateFrom?: string; // YYYY-MM-DD (WIB)
  dateTo?: string; // YYYY-MM-DD (WIB)
  page?: number;
}

export async function listAuditLogs(filter: AuditLogFilter) {
  // PROTEKSI: Hanya OWNER yang boleh menjalankan query ini
  await requireRole("OWNER");

  const pageSize = 20;
  const page = Math.max(1, filter.page || 1);
  const skip = (page - 1) * pageSize;

  const where: Prisma.AuditLogWhereInput = {};

  if (filter.action) {
    where.action = filter.action;
  }

  if (filter.entityId) {
    where.entityId = { contains: filter.entityId, mode: "insensitive" };
  }

  if (filter.dateFrom || filter.dateTo) {
    where.createdAt = {};
    if (filter.dateFrom) {
      where.createdAt.gte = parseWIBToUTC(`${filter.dateFrom}T00:00`);
    }
    if (filter.dateTo) {
      where.createdAt.lte = parseWIBToUTC(`${filter.dateTo}T23:59`);
    }
  }

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);

  const userIds = Array.from(
    new Set(
      items
        .filter((i) => i.actorType === "USER")
        .map((i) => i.actorId)
        .filter((id): id is string => typeof id === "string")
    )
  );

  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, nama: true },
  });

  const userMap = new Map(users.map((u) => [u.id, u.nama]));

  const itemsWithActor = items.map((item) => {
    let actorName: string;
    if (item.actorType === "USER") {
      actorName = item.actorId
        ? userMap.get(item.actorId) || "User Tidak Dikenal"
        : "User Tidak Dikenal";
    } else {
      actorName = item.actorType;
    }
    return { ...item, actorName };
  });

  return {
    items: itemsWithActor,
    total,
    page,
    pageCount: Math.ceil(total / pageSize),
  };
}

export const AUDIT_ACTIONS = [
  "unit.create",
  "unit.update",
  "unit.status",
  "unit.delete",
  "unit.restore",
  "policy.create_version",
  "blackout.create",
  "blackout.update",
  "blackout.delete",
];
