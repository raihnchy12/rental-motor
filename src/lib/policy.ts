import { prisma } from "@/lib/prisma";
import { pickPolicy, type PolicyData, type UnitForPolicy } from "@/lib/policy-core";

// Re-export fungsi murni supaya konsumen cukup import dari "@/lib/policy".
// Untuk kebutuhan client-side, import LANGSUNG dari "@/lib/policy-core"
// agar tidak ikut memuat prisma.
export { pickPolicy, toSnapshot, fromSnapshot } from "@/lib/policy-core";
export type { PolicyData, UnitForPolicy, PolicySnapshot } from "@/lib/policy-core";

/**
 * Mengambil policy efektif dari database untuk unit tertentu pada waktu tertentu.
 * Fungsi ini melakukan query ke DB dan memanggil pickPolicy.
 *
 * CATATAN: fungsi ini SERVER-ONLY karena memakai prisma.
 * Untuk perhitungan murni (hitungHarga, hitungDenda, dsb.), gunakan
 * fungsi dari `policy-core.ts` atau `pricing.ts`.
 */
export async function resolvePolicy(
  unit: UnitForPolicy,
  at: Date = new Date()
): Promise<PolicyData> {
  const candidates = await prisma.policy.findMany({
    where: {
      OR: [
        { scope: "UNIT", scopeKey: unit.id },
        { scope: "TYPE", scopeKey: unit.tipe },
        { scope: "GLOBAL", scopeKey: null },
      ],
      effectiveFrom: { lte: at },
    },
    orderBy: { version: "desc" },
  });

  const selected = pickPolicy(candidates, unit, at);

  if (!selected) {
    throw new Error(
      `Policy tidak ditemukan untuk unit ${unit.id} (tipe: ${unit.tipe}) pada waktu ${at.toISOString()}`
    );
  }

  // Buang createdAt agar sesuai dengan tipe PolicyData
  const { createdAt: _createdAt, ...data } = selected;
  void _createdAt;
  return data;
}
