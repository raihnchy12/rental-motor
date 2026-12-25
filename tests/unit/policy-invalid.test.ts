import { describe, it, expect } from "vitest";
import { policySchema } from "@/lib/zod-schemas";

// ============================================================
// Payload valid sebagai baseline (semua field baik-baik saja).
// Setiap test meng-override satu field untuk memicu error.
// ============================================================
function makeValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    scope: "GLOBAL" as const,
    scopeKey: null,
    billingMode: "HYBRID" as const,
    hargaPerJam: 10000,
    hargaHarian: 150000,
    minDurasiJam: 12,
    hargaMinimum: null,
    diskonMingguan: 10,
    diskonBulanan: 20,
    bufferJam: 2,
    bufferAntarJemput: 3,
    dendaTier: {
      mode: "PER_BLOK" as const,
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
    changeReason: "Perubahan tarif normal untuk verifikasi",
    ...overrides,
  };
}

/**
 * Helper: assert bahwa payload ditolak DAN error muncul di path tertentu
 * dengan pesan yang memuat substring tertentu.
 */
function expectFieldError(
  payload: Record<string, unknown>,
  path: string[],
  messageContains: string
) {
  const result = policySchema.safeParse(payload);
  expect(result.success).toBe(false);
  if (result.success) return;

  const allIssues = result.error.issues.filter(
    (issue) =>
      issue.path.length === path.length &&
      issue.path.every((segment, i) => String(segment) === path[i])
  );

  expect(allIssues.length).toBeGreaterThan(0);
  const matched = allIssues.some((i) =>
    i.message.toLowerCase().includes(messageContains.toLowerCase())
  );
  expect(matched).toBe(true);
}

// ============================================================
// POL-010: 5 skenario utama + tepi + regression
// ============================================================
describe("POL-010: Policy tidak valid ditolak dengan pesan jelas", () => {
  it("baseline: payload valid diterima (sanity check)", () => {
    const result = policySchema.safeParse(makeValidPayload());
    expect(result.success).toBe(true);
  });

  // ── Kasus 1: jamBuka > jamTutup ──
  it("menolak jamBuka > jamTutup", () => {
    expectFieldError(
      makeValidPayload({ jamBuka: "22:00", jamTutup: "06:00" }),
      ["jamTutup"],
      "Jam tutup harus lebih lambat dari jam buka"
    );
  });

  it("menolak jamBuka === jamTutup", () => {
    expectFieldError(
      makeValidPayload({ jamBuka: "08:00", jamTutup: "08:00" }),
      ["jamTutup"],
      "Jam tutup harus lebih lambat dari jam buka"
    );
  });

  // ── Kasus 2: persen 150 ──
  it("menolak diskonMingguan = 150%", () => {
    expectFieldError(makeValidPayload({ diskonMingguan: 150 }), ["diskonMingguan"], "Maks 100");
  });

  it("menolak diskonBulanan = 150%", () => {
    expectFieldError(makeValidPayload({ diskonBulanan: 150 }), ["diskonBulanan"], "Maks 100");
  });

  it("menolak diskonMingguan negatif", () => {
    expectFieldError(makeValidPayload({ diskonMingguan: -10 }), ["diskonMingguan"], "Min 0");
  });

  // ── Kasus 3: blokMenit 0 ──
  it("menolak dendaTier.blokMenit = 0", () => {
    expectFieldError(
      makeValidPayload({
        dendaTier: {
          mode: "PER_BLOK",
          blokMenit: 0,
          nominalPerBlok: 5000,
          hitungSetelahGrace: true,
          maksKaliHargaHarianPer24Jam: 1,
        },
      }),
      ["dendaTier", "blokMenit"],
      "Blok menit minimal 1"
    );
  });

  it("menolak dendaTier.blokMenit > 120", () => {
    expectFieldError(
      makeValidPayload({
        dendaTier: {
          mode: "PER_BLOK",
          blokMenit: 200,
          nominalPerBlok: 5000,
          hitungSetelahGrace: true,
          maksKaliHargaHarianPer24Jam: 1,
        },
      }),
      ["dendaTier", "blokMenit"],
      "Blok menit maksimal 120"
    );
  });

  // ── Kasus 4: nominalPerBlok negatif ──
  it("menolak dendaTier.nominalPerBlok negatif", () => {
    expectFieldError(
      makeValidPayload({
        dendaTier: {
          mode: "PER_BLOK",
          blokMenit: 15,
          nominalPerBlok: -5000,
          hitungSetelahGrace: true,
          maksKaliHargaHarianPer24Jam: 1,
        },
      }),
      ["dendaTier", "nominalPerBlok"],
      "Nominal per blok tidak boleh negatif"
    );
  });

  // ── Kasus 5: changeReason kosong ──
  it("menolak changeReason = ''", () => {
    expectFieldError(
      makeValidPayload({ changeReason: "" }),
      ["changeReason"],
      "Alasan perubahan minimal 5 karakter"
    );
  });

  it("menolak changeReason terlalu pendek (< 5 karakter)", () => {
    expectFieldError(
      makeValidPayload({ changeReason: "abc" }),
      ["changeReason"],
      "Alasan perubahan minimal 5 karakter"
    );
  });

  // ── Invariant: baseline masih lolos ──
  it("menerima policy yang sepenuhnya valid (baseline sanity)", () => {
    const result = policySchema.safeParse(makeValidPayload());
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.diskonMingguan).toBe(10);
      expect(result.data.dendaTier.blokMenit).toBe(15);
    }
  });

  // ── Regression: superRefine hargaHarian >= minDurasiJam × hargaPerJam ──
  it("menolak hargaHarian < (minDurasiJam × hargaPerJam)", () => {
    expectFieldError(
      makeValidPayload({ hargaHarian: 50_000, minDurasiJam: 12, hargaPerJam: 10_000 }),
      ["hargaHarian"],
      "Harga harian tidak boleh lebih murah"
    );
  });
});
