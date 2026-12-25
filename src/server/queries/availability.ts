import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pickPolicy } from "@/lib/policy-core";
import { hitungHarga } from "@/lib/pricing";

export interface AvailableUnit {
  unitId: string;
  slug: string;
  tipe: string;
  bufferSampai: Date;
  estimasiHarga: number | null;
}

export interface ListAvailableUnitsParams {
  mulai: Date;
  selesai: Date;
  denganAntarJemput?: boolean;
  tipe?: string;
}

/**
 * Mencari semua unit yang tersedia pada rentang [mulai, selesai+buffer).
 *
 * OPTIMASI (hindari N+1):
 * 1. 1 query: ambil semua unit aktif.
 * 2. 1 query: ambil semua policy kandidat, lalu pickPolicy per unit in-memory.
 * 3. Group unit berdasarkan bufferSampai → 1 raw query per group.
 *
 * Untuk N unit dengan buffer yang sama → hanya 3 query total (bukan N×2+1).
 *
 * ⚠️ CATATAN: Fungsi ini PRE-CHECK untuk UX (tampilkan unit di katalog).
 * Jaminan anti double-booking tetap ada di EXCLUDE constraint database
 * saat createBooking benar-benar melakukan INSERT.
 */
export async function listAvailableUnits(
  params: ListAvailableUnitsParams
): Promise<AvailableUnit[]> {
  const { mulai, selesai, denganAntarJemput, tipe } = params;
  const now = new Date();

  // ===== Query 1: ambil semua unit aktif =====
  const units = await prisma.unit.findMany({
    where: {
      deletedAt: null,
      status: { not: "MAINTENANCE" },
      tipe: tipe || undefined,
    },
    select: { id: true, slug: true, tipe: true },
  });
  if (units.length === 0) return [];

  // ===== Query 2: ambil semua policy kandidat =====
  const policies = await prisma.policy.findMany({
    where: { effectiveFrom: { lte: now } },
    orderBy: { version: "desc" },
  });

  // ===== In-memory: resolve policy per unit, hitung bufferSampai & estimasi harga =====
  const withMeta: AvailableUnit[] = [];
  for (const u of units) {
    const policy = pickPolicy(policies, { id: u.id, tipe: u.tipe }, now);
    if (!policy) continue; // lewati unit yang tidak punya policy sama sekali

    const bufferJam = denganAntarJemput ? policy.bufferAntarJemput : policy.bufferJam;
    const bufferSampai = new Date(selesai.getTime() + bufferJam * 3600 * 1000);

    let estimasiHarga: number | null = null;
    try {
      estimasiHarga = hitungHarga(mulai, selesai, policy).total;
    } catch {
      estimasiHarga = null;
    }

    withMeta.push({
      unitId: u.id,
      slug: u.slug,
      tipe: u.tipe,
      bufferSampai,
      estimasiHarga,
    });
  }

  if (withMeta.length === 0) return [];

  // ===== Group unit berdasarkan bufferSampai (ms) =====
  const groups = new Map<number, AvailableUnit[]>();
  for (const item of withMeta) {
    const key = item.bufferSampai.getTime();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  // ===== Per group: 1 raw query gabungan Booking + Blackout overlap =====
  const bentrokUnitIds = new Set<string>();

  for (const [bufferMs, groupItems] of groups.entries()) {
    const bufferSampai = new Date(bufferMs);
    const unitIds = groupItems.map((g) => g.unitId);

    const rows = await prisma.$queryRaw<{ unitId: string }[]>`
      SELECT DISTINCT "unitId" FROM (
        -- Booking overlap: tstzrange && tstzrange
        SELECT "unitId" FROM "Booking"
        WHERE "unitId" IN (${Prisma.join(unitIds)})
          AND "status" IN ('PENDING', 'CONFIRMED', 'ACTIVE', 'RETURNED', 'LATE')
          AND tstzrange("mulai", "bufferSampai", '[)')
              && tstzrange(${mulai}::timestamptz, ${bufferSampai}::timestamptz, '[)')
        UNION ALL
        -- Blackout overlap: blackout.mulai < bufferSampai AND blackout.selesai > mulai
        SELECT "unitId" FROM "Blackout"
        WHERE "unitId" IN (${Prisma.join(unitIds)})
          AND "mulai" < ${bufferSampai}::timestamptz
          AND "selesai" > ${mulai}::timestamptz
      ) AS sub
    `;

    for (const row of rows) {
      bentrokUnitIds.add(row.unitId);
    }
  }

  // ===== Filter unit yang bentrok =====
  return withMeta.filter((item) => !bentrokUnitIds.has(item.unitId));
}
