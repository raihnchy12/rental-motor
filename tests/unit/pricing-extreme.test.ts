import { describe, it, expect } from "vitest";
import { hitungHarga, validateBookingWindow } from "@/lib/pricing";
import type { PolicyData } from "@/lib/policy";

const createMockPolicy = (overrides: Partial<PolicyData>): PolicyData =>
  ({
    id: "p1",
    scope: "GLOBAL",
    scopeKey: null,
    version: 1,
    effectiveFrom: new Date(),
    billingMode: "HYBRID",
    hargaPerJam: 10000,
    hargaHarian: 150000,
    minDurasiJam: 12,
    hargaMinimum: null,
    diskonMingguan: 10,
    diskonBulanan: 20,
    bufferJam: 2,
    bufferAntarJemput: 3,
    dendaTier: {},
    graceMenit: 15,
    depositNominal: 0,
    jamBuka: "08:00",
    jamTutup: "20:00",
    biayaLuarJam: 25000,
    pendingTimeoutMenit: 120,
    maxDurasiHari: 30,
    refundH3Persen: 100,
    refundH1Persen: 50,
    refundNoShowPersen: 0,
    createdBy: "u1",
    changeReason: null,
    createdAt: new Date(),
    ...overrides,
  }) as unknown as PolicyData;

describe("Pricing Extreme Cases (PRC-007)", () => {
  const basePolicy = createMockPolicy({});

  it("harus memastikan semua output adalah bilangan bulat (Number.isInteger) dan tidak negatif", () => {
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-01T23:30:00Z"); // 13.5 jam (dibulatkan 14 jam)

    const result = hitungHarga(mulai, selesai, basePolicy, { biayaLuarJam: 25000 });

    expect(Number.isInteger(result.total)).toBe(true);
    expect(Number.isInteger(result.hargaDasar)).toBe(true);
    expect(Number.isInteger(result.diskon)).toBe(true);
    expect(result.total).toBeGreaterThanOrEqual(0);

    // Cek juga rincian
    for (const r of result.rincian) {
      expect(Number.isInteger(r.nominal)).toBe(true);
    }
  });

  it("harus menangani input selesai sama dengan mulai dengan error jelas", () => {
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-01T10:00:00Z");

    expect(() => hitungHarga(mulai, selesai, basePolicy)).toThrow(/INVALID_DURATION/);

    const validasi = validateBookingWindow(mulai, selesai, basePolicy);
    expect(validasi.ok).toBe(false);
    expect(validasi.errors[0]).toContain("Waktu selesai harus lebih lambat");
  });

  it("harus menangani durasi 90 hari (ekstrem) dengan error jelas jika maxDurasiHari 30", () => {
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-04-01T10:00:00Z"); // 90 hari kemudian

    const validasi = validateBookingWindow(mulai, selesai, basePolicy);
    expect(validasi.ok).toBe(false);
    expect(validasi.errors.some((e) => e.includes("melebihi batas maksimal"))).toBe(true);
  });

  it("harus menghitung dengan benar untuk policy hargaPerJam = 1 (ekstrem murah)", () => {
    const cheapPolicy = createMockPolicy({
      hargaPerJam: 1,
      hargaHarian: 10,
      minDurasiJam: 12,
      diskonMingguan: 0,
      diskonBulanan: 0,
    });

    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-01T20:00:00Z"); // 10 jam (minimal 12)

    const result = hitungHarga(mulai, selesai, cheapPolicy);

    expect(result.total).toBe(12); // 12 jam x Rp 1
    expect(Number.isInteger(result.total)).toBe(true);
    expect(Number.isNaN(result.total)).toBe(false);
  });

  it("tidak boleh menghasilkan NaN atau Infinity pada kondisi apa pun", () => {
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-02T10:00:00Z"); // 24 jam

    const result = hitungHarga(mulai, selesai, basePolicy);

    expect(Number.isNaN(result.total)).toBe(false);
    expect(Number.isFinite(result.total)).toBe(true);
    expect(result.total).toBe(150000); // 1 hari
  });
});
