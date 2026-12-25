import { prisma } from "@/lib/prisma";

/**
 * Mengambil semua versi terbaru dari setiap scope (GLOBAL, TYPE, UNIT).
 * Menggunakan Map untuk memastikan hanya versi tertinggi yang diambil.
 */
export async function getAllLatestPolicies() {
  const policies = await prisma.policy.findMany({
    orderBy: { version: "desc" },
  });

  const latestMap = new Map<string, (typeof policies)[0]>();
  for (const p of policies) {
    const key = `${p.scope}-${p.scopeKey || "null"}`;
    if (!latestMap.has(key)) {
      latestMap.set(key, p);
    }
  }
  return Array.from(latestMap.values());
}

/**
 * Mengambil daftar tipe motor dan unit yang aktif untuk dropdown filter.
 */
export async function getPolicyTargets() {
  const types = await prisma.unit.findMany({
    where: { deletedAt: null },
    select: { tipe: true },
    distinct: ["tipe"],
    orderBy: { tipe: "asc" },
  });

  const units = await prisma.unit.findMany({
    where: { deletedAt: null },
    select: { id: true, platNomor: true, tipe: true },
    orderBy: { platNomor: "asc" },
  });

  return {
    types: types.map((t) => t.tipe),
    units,
  };
}

export async function getAllPolicyVersions() {
  const policies = await prisma.policy.findMany({
    orderBy: [{ scope: "asc" }, { scopeKey: "asc" }, { version: "desc" }],
  });

  if (policies.length === 0) return [];

  const creatorIds = Array.from(new Set(policies.map((p) => p.createdBy)));
  const users = await prisma.user.findMany({
    where: { id: { in: creatorIds } },
    select: { id: true, nama: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u.nama]));

  return policies.map((p) => ({
    ...p,
    creatorName: userMap.get(p.createdBy) ?? "Tidak diketahui",
  }));
}

export type PolicyVersionWithCreator = Awaited<ReturnType<typeof getAllPolicyVersions>>[number];
