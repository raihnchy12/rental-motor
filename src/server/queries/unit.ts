import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { Prisma, UnitStatus } from "@prisma/client";

// 1. Deklarasi Helper ini di paling atas
export const activeUnitWhere = { deletedAt: null };

interface ListUnitsParams {
  status?: string;
  tipe?: string;
  q?: string;
  page?: number | string;
}

export async function listUnits({ status, tipe, q, page = 1 }: ListUnitsParams) {
  const currentPage = Math.max(1, Number(page) || 1);
  const limit = 20;
  const skip = (currentPage - 1) * limit;

  // Gunakan helper activeUnitWhere
  const where: Prisma.UnitWhereInput = {
    ...activeUnitWhere,
  };

  if (status && status !== "ALL") {
    where.status = status as UnitStatus;
  }

  if (tipe && tipe !== "ALL") {
    where.tipe = tipe;
  }

  if (q) {
    where.OR = [
      { platNomor: { contains: q, mode: "insensitive" } },
      { tipe: { contains: q, mode: "insensitive" } },
      { slug: { contains: q, mode: "insensitive" } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.unit.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.unit.count({ where }),
  ]);

  return {
    items,
    total,
    page: currentPage,
    pageCount: Math.ceil(total / limit),
  };
}

export async function getUniqueUnitTypes() {
  const units = await prisma.unit.findMany({
    where: activeUnitWhere,
    select: { tipe: true },
    distinct: ["tipe"],
    orderBy: { tipe: "asc" },
  });
  return units.map((u) => u.tipe);
}

// 2. Tambahkan fungsi ini untuk katalog publik (untuk test FLEET-007)
export async function getPublicCatalog() {
  return prisma.unit.findMany({
    where: activeUnitWhere, // Sekarang variabel ini sudah dikenali
    orderBy: { createdAt: "desc" },
  });
}

// ============================================================
// CATALOG (CAT-001)
// ============================================================

export interface CatalogTypeGroup {
  tipe: string;
  unitsCount: number;
  hargaPerJam: number;
  hargaHarian: number;
  minDurasiJam: number;
  sampleUnit: {
    id: string;
    slug: string;
    platNomor: string;
  };
}

/**
 * Daftar katalog: unit aktif (deletedAt null, bukan MAINTENANCE)
 * dikelompokkan per tipe, dengan harga dari policy efektif (TYPE > GLOBAL).
 *
 * Untuk resolve policy TYPE, kirim id="" agar tidak match UNIT policy —
 * fallback otomatis ke TYPE scope lalu GLOBAL.
 */
export async function listCatalog(): Promise<CatalogTypeGroup[]> {
  const { resolvePolicy } = await import("@/lib/policy");

  const units = await prisma.unit.findMany({
    where: {
      deletedAt: null,
      status: { not: "MAINTENANCE" },
    },
    select: {
      id: true,
      platNomor: true,
      tipe: true,
      slug: true,
    },
    orderBy: [{ tipe: "asc" }, { createdAt: "asc" }],
  });

  // Group per tipe
  const groupedByTipe = new Map<string, typeof units>();
  for (const unit of units) {
    if (!groupedByTipe.has(unit.tipe)) {
      groupedByTipe.set(unit.tipe, []);
    }
    groupedByTipe.get(unit.tipe)!.push(unit);
  }

  const now = new Date();
  const resolvedGroups = await Promise.all(
    Array.from(groupedByTipe.entries()).map(async ([tipe, tipeUnits]) => {
      try {
        // id="" → tidak match UNIT policy, fallback ke TYPE → GLOBAL
        const policy = await resolvePolicy({ id: "", tipe }, now);
        const sample = tipeUnits[0]!;

        return {
          tipe,
          unitsCount: tipeUnits.length,
          hargaPerJam: policy.hargaPerJam,
          hargaHarian: policy.hargaHarian,
          minDurasiJam: policy.minDurasiJam,
          sampleUnit: {
            id: sample.id,
            slug: sample.slug,
            platNomor: sample.platNomor,
          },
        } satisfies CatalogTypeGroup;
      } catch {
        // Skip tipe yang tidak punya policy (edge case — GLOBAL harus selalu ada)
        return null;
      }
    })
  );

  return resolvedGroups.filter((group): group is CatalogTypeGroup => group !== null);
}

// ============================================================
// DETAIL BY SLUG (CAT-002)
// ============================================================

export const getUnitDetailBySlug = cache(async (slug: string) => {
  return prisma.unit.findUnique({
    where: { slug },
    select: {
      id: true,
      platNomor: true,
      tipe: true,
      slug: true,
      status: true,
      deletedAt: true,
    },
  });
});

export async function getAllActiveSlugs(): Promise<string[]> {
  const units = await prisma.unit.findMany({
    where: { deletedAt: null },
    select: { slug: true },
  });
  return units.map((u) => u.slug);
}
