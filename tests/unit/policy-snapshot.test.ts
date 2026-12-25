import { describe, it, expect } from "vitest";
// SEBELUM: import { toSnapshot, fromSnapshot } from "@/lib/policy";
// SESUDAH:
import { toSnapshot, fromSnapshot } from "@/lib/policy-core";
import type { PolicyData } from "@/lib/policy-core";

function makeSamplePolicy(overrides: Partial<PolicyData> = {}): PolicyData {
  const base: PolicyData = {
    id: "pol_test_1",
    scope: "GLOBAL",
    scopeKey: null,
    version: 1,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    billingMode: "HYBRID",
    hargaPerJam: 10000,
    hargaHarian: 150000,
    minDurasiJam: 12,
    hargaMinimum: null,
    diskonMingguan: 10,
    diskonBulanan: 20,
    bufferJam: 2,
    bufferAntarJemput: 3,
    dendaTier: {
      mode: "PER_BLOK",
      blokMenit: 15,
      nominalPerBlok: 5000,
      hitungSetelahGrace: true,
      maksKaliHargaHarianPer24Jam: 1,
    },
    graceMenit: 15,
    depositNominal: 200000,
    jamBuka: "08:00",
    jamTutup: "20:00",
    biayaLuarJam: 25000,
    pendingTimeoutMenit: 120,
    maxDurasiHari: 30,
    refundH3Persen: 100,
    refundH1Persen: 50,
    refundNoShowPersen: 0,
    createdBy: "user_1",
    changeReason: "Seed awal",
  };

  return { ...base, ...overrides };
}

describe("toSnapshot / fromSnapshot (POL-006)", () => {
  it("round-trip menghasilkan nilai yang identik", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    const restored = fromSnapshot(snapshot);
    expect(restored).toEqual(snapshot);
  });

  it("menghapus field internal (id, createdAt, updatedAt)", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    expect(snapshot).not.toHaveProperty("id");
    expect(snapshot).not.toHaveProperty("createdAt");
    expect(snapshot).not.toHaveProperty("updatedAt");
  });

  it("mengubah effectiveFrom Date → string ISO", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    expect(typeof snapshot.effectiveFrom).toBe("string");
    expect(snapshot.effectiveFrom).toBe(policy.effectiveFrom.toISOString());
  });

  it("snapshot JSON-serializable (round-trip via JSON.stringify/parse)", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    const jsonString = JSON.stringify(snapshot);
    const parsed = JSON.parse(jsonString);
    const restored = fromSnapshot(parsed);
    expect(restored).toEqual(snapshot);
  });

  it("memvalidasi dendaTier (menolak mode invalid)", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    const broken = { ...snapshot, dendaTier: { mode: "INVALID" } };
    expect(() => fromSnapshot(broken)).toThrow();
  });

  it("menolak harga negatif / nol", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    const broken = { ...snapshot, hargaPerJam: 0 };
    expect(() => fromSnapshot(broken)).toThrow();
  });

  it("toSnapshot memvalidasi policy yang tidak valid", () => {
    const invalid = makeSamplePolicy({ hargaPerJam: 0 });
    expect(() => toSnapshot(invalid)).toThrow();
  });

  it("menyimpan snapshotAt sebagai string ISO", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    expect(typeof snapshot.snapshotAt).toBe("string");
    expect(Number.isNaN(Date.parse(snapshot.snapshotAt || ""))).toBe(false);
  });

  it("snapshot bersifat snapshot: mengubah policy asli tidak mengubah snapshot", () => {
    const policy = makeSamplePolicy();
    const snapshot = toSnapshot(policy);
    policy.hargaPerJam = 999999;
    expect(snapshot.hargaPerJam).toBe(10000);
  });
});
