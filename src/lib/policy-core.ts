import type { Policy, Prisma } from "@prisma/client";
import { policySnapshotSchema, type PolicySnapshot } from "@/lib/zod-schemas";

export type { PolicySnapshot };

// Tipe minimal unit yang dibutuhkan untuk resolusi policy
export type PolicyData = Omit<Policy, "createdAt">;
export type UnitForPolicy = { id: string; tipe: string };

/**
 * Fungsi murni untuk memilih policy terbaik dari kandidat yang sudah ada.
 * Prioritas: UNIT > TYPE > GLOBAL.
 */
export function pickPolicy(
  candidates: Policy[],
  unit: UnitForPolicy,
  at: Date = new Date()
): Policy | null {
  // 1. Cek UNIT
  const unitPolicies = candidates
    .filter((p) => p.scope === "UNIT" && p.scopeKey === unit.id && p.effectiveFrom <= at)
    .sort((a, b) => b.version - a.version);
  if (unitPolicies.length > 0) return unitPolicies[0]!;

  // 2. Cek TYPE
  const typePolicies = candidates
    .filter((p) => p.scope === "TYPE" && p.scopeKey === unit.tipe && p.effectiveFrom <= at)
    .sort((a, b) => b.version - a.version);
  if (typePolicies.length > 0) return typePolicies[0]!;

  // 3. Cek GLOBAL
  const globalPolicies = candidates
    .filter((p) => p.scope === "GLOBAL" && p.scopeKey === null && p.effectiveFrom <= at)
    .sort((a, b) => b.version - a.version);
  if (globalPolicies.length > 0) return globalPolicies[0]!;

  return null;
}

/**
 * Serialisasi PolicyData (Prisma) → JSON-safe snapshot.
 * Sesuai test, field internal seperti `id` dan `createdAt` DIHAPUS dari snapshot.
 */
export function toSnapshot(policy: PolicyData): PolicySnapshot {
  const effectiveFromIso =
    policy.effectiveFrom instanceof Date
      ? policy.effectiveFrom.toISOString()
      : new Date(String(policy.effectiveFrom)).toISOString();

  const raw = {
    // id: policy.id,  <-- Dihapus
    scope: policy.scope,
    scopeKey: policy.scopeKey,
    version: policy.version,
    effectiveFrom: effectiveFromIso,
    createdBy: policy.createdBy,
    changeReason: policy.changeReason,
    billingMode: policy.billingMode,
    hargaPerJam: policy.hargaPerJam,
    hargaHarian: policy.hargaHarian,
    minDurasiJam: policy.minDurasiJam,
    hargaMinimum: policy.hargaMinimum,
    diskonMingguan: policy.diskonMingguan,
    diskonBulanan: policy.diskonBulanan,
    bufferJam: policy.bufferJam,
    bufferAntarJemput: policy.bufferAntarJemput,
    dendaTier: policy.dendaTier,
    graceMenit: policy.graceMenit,
    depositNominal: policy.depositNominal,
    jamBuka: policy.jamBuka,
    jamTutup: policy.jamTutup,
    biayaLuarJam: policy.biayaLuarJam,
    pendingTimeoutMenit: policy.pendingTimeoutMenit,
    maxDurasiHari: policy.maxDurasiHari,
    refundH3Persen: policy.refundH3Persen,
    refundH1Persen: policy.refundH1Persen,
    refundNoShowPersen: policy.refundNoShowPersen,
    snapshotAt: new Date().toISOString(),
  };

  return policySnapshotSchema.parse(raw);
}

/**
 * Parse & validasi JSON dari `Booking.policySnapshot`.
 */
export function fromSnapshot(json: unknown): PolicySnapshot {
  return policySnapshotSchema.parse(json);
}

/**
 * Ringkasan policy untuk `AuditLog.before` / `AuditLog.after` (POL-007).
 */
export function policyToAuditSummary(policy: Policy | null): Prisma.InputJsonObject | null {
  if (!policy) return null;

  const { id: _id, createdAt: _createdAt, ...rest } = policy;
  void _id;
  void _createdAt;

  return {
    ...rest,
    effectiveFrom:
      policy.effectiveFrom instanceof Date
        ? policy.effectiveFrom.toISOString()
        : String(policy.effectiveFrom),
  } as Prisma.InputJsonObject;
}
