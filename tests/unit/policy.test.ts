import { describe, it, expect } from "vitest";
// SEBELUM: import { pickPolicy, type UnitForPolicy } from "@/lib/policy";
// SESUDAH:
import { pickPolicy, type UnitForPolicy } from "@/lib/policy-core";
import type { Policy } from "@prisma/client";

// ==========================================
// Factory: membuat Policy dummy
// ==========================================
let counter = 0;
function makePolicy(overrides: Partial<Policy> = {}): Policy {
  counter += 1;
  return {
    id: `pol_test_${counter}`,
    scope: "GLOBAL",
    scopeKey: null,
    version: 1,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    billingMode: "HYBRID",
    hargaPerJam: 10000,
    hargaHarian: 150000,
    minDurasiJam: 12,
    hargaMinimum: null,
    diskonMingguan: 0,
    diskonBulanan: 0,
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
    changeReason: "Test",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function expectNonNull(result: Policy | null): Policy {
  expect(result).not.toBeNull();
  if (!result) throw new Error("policy harus ditemukan");
  return result;
}

describe("pickPolicy (POL-008)", () => {
  const unit: UnitForPolicy = { id: "unit_1", tipe: "Matic 125cc" };
  const at = new Date("2026-06-01T00:00:00.000Z");

  it("(1) hanya GLOBAL → memilih GLOBAL", () => {
    const result = expectNonNull(pickPolicy([makePolicy()], unit, at));
    expect(result.scope).toBe("GLOBAL");
  });

  it("(2) TYPE menang atas GLOBAL", () => {
    const candidates = [
      makePolicy({ scope: "GLOBAL", scopeKey: null }),
      makePolicy({ scope: "TYPE", scopeKey: unit.tipe }),
    ];
    const result = expectNonNull(pickPolicy(candidates, unit, at));
    expect(result.scope).toBe("TYPE");
  });

  it("(3) UNIT menang atas TYPE dan GLOBAL", () => {
    const candidates = [
      makePolicy({ scope: "GLOBAL", scopeKey: null }),
      makePolicy({ scope: "TYPE", scopeKey: unit.tipe }),
      makePolicy({ scope: "UNIT", scopeKey: unit.id }),
    ];
    const result = expectNonNull(pickPolicy(candidates, unit, at));
    expect(result.scope).toBe("UNIT");
  });

  it("(4) versi tertinggi yang effectiveFrom <= at dipilih", () => {
    const candidates = [
      makePolicy({
        scope: "GLOBAL",
        scopeKey: null,
        version: 1,
        effectiveFrom: new Date("2025-01-01T00:00:00.000Z"),
      }),
      makePolicy({
        scope: "GLOBAL",
        scopeKey: null,
        version: 2,
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
      }),
      makePolicy({
        scope: "GLOBAL",
        scopeKey: null,
        version: 3,
        effectiveFrom: new Date("2026-05-01T00:00:00.000Z"),
      }),
    ];
    const result = expectNonNull(pickPolicy(candidates, unit, at));
    expect(result.version).toBe(3);
  });

  it("(5) versi masa depan diabaikan sebelum waktunya, dipakai setelahnya", () => {
    const candidates = [
      makePolicy({
        scope: "GLOBAL",
        scopeKey: null,
        version: 1,
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
      }),
      makePolicy({
        scope: "GLOBAL",
        scopeKey: null,
        version: 2,
        effectiveFrom: new Date("2026-12-01T00:00:00.000Z"),
      }),
    ];

    const before = expectNonNull(pickPolicy(candidates, unit, at));
    expect(before.version).toBe(1);

    const after = expectNonNull(pickPolicy(candidates, unit, new Date("2026-12-15T00:00:00.000Z")));
    expect(after.version).toBe(2);
  });

  it("(6) tanpa GLOBAL → mengembalikan null", () => {
    const result = pickPolicy([makePolicy({ scope: "TYPE", scopeKey: "tipe_lain" })], unit, at);
    expect(result).toBeNull();
  });

  it("(7) scopeKey tidak cocok → diabaikan", () => {
    const candidates = [
      makePolicy({ scope: "TYPE", scopeKey: "Bebek" }),
      makePolicy({ scope: "UNIT", scopeKey: "unit_lain" }),
    ];
    const result = pickPolicy(candidates, unit, at);
    expect(result).toBeNull();
  });
});
