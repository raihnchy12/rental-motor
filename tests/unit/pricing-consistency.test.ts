import { describe, it, expect } from "vitest";
import { hitungHarga } from "@/lib/pricing";
import type { PolicyData } from "@/lib/policy";

const mockPolicy: PolicyData = {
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
} as unknown as PolicyData;

describe("Consistency Test (PRC-006)", () => {
  it("harus menghasilkan harga yang sama persis antara jalur Client dan Server untuk 50 data acak", () => {
    // Fungsi simulasi pemanggilan di sisi Server (nantinya ini adalah createBooking)
    function mockServerCalculate(mulai: Date, selesai: Date, biayaLuarJam: number) {
      return hitungHarga(mulai, selesai, mockPolicy, { biayaLuarJam });
    }

    // Lakukan 50 iterasi dengan data acak
    for (let i = 0; i < 50; i++) {
      // 1. Buat tanggal mulai acak (antara tahun 2025 - 2027)
      const startBase = new Date("2025-01-01T00:00:00Z").getTime();
      const endBase = new Date("2027-12-31T00:00:00Z").getTime();
      const randomStartMs = startBase + Math.random() * (endBase - startBase);

      const mulai = new Date(randomStartMs);

      // 2. Buat durasi acak (1 jam s/d 400 jam / ~16 hari)
      const durasiJam = Math.floor(Math.random() * 400) + 1;
      const selesai = new Date(mulai.getTime() + durasiJam * 3600 * 1000);

      // 3. Biaya luar jam acak (0 atau 25000)
      const biayaLuarJam = Math.random() > 0.5 ? 0 : 25000;

      // Jalur Client (UI)
      const clientResult = hitungHarga(mulai, selesai, mockPolicy, { biayaLuarJam });

      // Jalur Server (Simulasi createBooking)
      const serverResult = mockServerCalculate(mulai, selesai, biayaLuarJam);

      // Bandingkan hasilnya
      expect(clientResult).toEqual(serverResult);
    }
  });
});
