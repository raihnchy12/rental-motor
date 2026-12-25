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

describe("Pricing Engine (PRC-001 s/d PRC-004)", () => {
  const basePolicy = createMockPolicy({});

  // ==========================================
  // TEST TABLE-DRIVEN UNTUK HITUNG HARGA (PRC-004)
  // ==========================================
  const durationTests = [
    { jam: 1, expected: 120000, desc: "1 jam (min 12 jam)" },
    { jam: 11, expected: 120000, desc: "11 jam (min 12 jam)" },
    { jam: 12, expected: 120000, desc: "12 jam" },
    { jam: 12.016, expected: 130000, desc: "12 jam 1 menit (dibulatkan 13 jam)" },
    { jam: 14, expected: 140000, desc: "14 jam" },
    { jam: 15, expected: 150000, desc: "15 jam (harga harian cap)" },
    { jam: 23, expected: 150000, desc: "23 jam (harga harian cap)" },
    { jam: 24, expected: 150000, desc: "24 jam (1 hari)" },
    { jam: 25, expected: 160000, desc: "25 jam (1 hari + 1 jam)" },
    { jam: 36, expected: 270000, desc: "36 jam (1 hari + 12 jam = 150k + 120k)" },
    { jam: 47, expected: 300000, desc: "47 jam (1 hari + 23 jam = 150k + 150k)" },
    { jam: 48, expected: 300000, desc: "48 jam (2 hari)" },
    { jam: 7 * 24, expected: 945000, desc: "7 hari (1.050.000 - 10%)" },
    { jam: 30 * 24, expected: 3600000, desc: "30 hari (4.500.000 - 20%)" },
  ];

  it.each(durationTests)("Durasi $desc -> Total Rp $expected", ({ jam, expected }) => {
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date(mulai.getTime() + jam * 3600 * 1000);

    const result = hitungHarga(mulai, selesai, basePolicy);

    expect(result.total).toBe(expected);
    expect(Number.isInteger(result.total)).toBe(true); // Properti: total selalu integer
  });

  // ==========================================
  // TEST KASUS TAMBAHAN
  // ==========================================
  it("harus memakai hargaMinimum jika total lebih kecil", () => {
    const policyWithMin = createMockPolicy({ hargaMinimum: 200000, minDurasiJam: 12 });
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-01T22:00:00Z"); // 12 jam (normalnya 120.000)

    const result = hitungHarga(mulai, selesai, policyWithMin);
    expect(result.total).toBe(200000);
    expect(result.hargaMinimumDipakai).toBe(true);
  });

  it("harus menghitung mode HOURLY", () => {
    const hourlyPolicy = createMockPolicy({ billingMode: "HOURLY", hargaPerJam: 10000 });
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-01T20:00:00Z"); // 10 jam (min 12)

    const result = hitungHarga(mulai, selesai, hourlyPolicy);
    expect(result.total).toBe(120000); // 12 x 10.000
  });

  it("harus menghitung mode FULL_DAY", () => {
    const fullDayPolicy = createMockPolicy({ billingMode: "FULL_DAY", hargaHarian: 150000 });
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-02T12:00:00Z"); // 26 jam (2 hari)

    const result = hitungHarga(mulai, selesai, fullDayPolicy);
    expect(result.total).toBe(300000); // 2 x 150.000
  });

  it("harus menambahkan biayaLuarJam ke total dan rincian (PRC-003)", () => {
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-01T22:00:00Z"); // 12 jam (normalnya 120.000)

    const result = hitungHarga(mulai, selesai, basePolicy, { biayaLuarJam: 25000 });
    expect(result.total).toBe(145000); // 120.000 + 25.000
    expect(result.rincian.some((r) => r.label === "Biaya luar jam" && r.nominal === 25000)).toBe(
      true
    );
  });

  it("harus melempar error jika waktu selesai <= waktu mulai", () => {
    const mulai = new Date("2026-01-01T10:00:00Z");
    const selesai = new Date("2026-01-01T10:00:00Z");
    expect(() => hitungHarga(mulai, selesai, basePolicy)).toThrow(/INVALID_DURATION/);
  });

  // ==========================================
  // TEST VALIDASI OPERASIONAL (PRC-003)
  // ==========================================
  describe("validateBookingWindow", () => {
    const now = new Date("2026-01-01T00:00:00Z");

    it("harus gagal jika melebihi maxDurasiHari", () => {
      const policy = createMockPolicy({ maxDurasiHari: 2 });
      const mulai = new Date("2026-01-02T10:00:00Z");
      const selesai = new Date("2026-01-05T10:00:00Z"); // 3 hari
      const result = validateBookingWindow(mulai, selesai, policy, now);
      expect(result.ok).toBe(false);
      expect(result.errors[0]).toContain("melebihi batas maksimal");
    });

    it("harus menambahkan biayaLuarJam jika ambil/kembali di luar operasional", () => {
      // 21:00 WIB = 14:00 UTC (di luar jam operasional 08:00 - 20:00 WIB)
      const mulai = new Date("2026-01-02T14:00:00Z");
      const selesai = new Date("2026-01-02T16:00:00Z"); // 23:00 WIB

      const result = validateBookingWindow(mulai, selesai, basePolicy, now);

      expect(result.kejadianLuarJam).toContain("PENGAMBILAN");
      expect(result.kejadianLuarJam).toContain("PENGEMBALIAN");
      expect(result.biayaLuarJam).toBe(50000); // 25.000 x 2 (ambil dan kembali)
    });
  });
});
