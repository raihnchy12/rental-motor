import { describe, it, expect } from "vitest";
import { policySchema } from "@/lib/zod-schemas";

describe("Policy Schema Validation (POL-002)", () => {
  const validData = {
    scope: "GLOBAL",
    scopeKey: null,
    billingMode: "HYBRID",
    hargaPerJam: 10000,
    hargaHarian: 120000,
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
    changeReason: "Update tarif akhir tahun",
  };

  it("harus lolos (valid) untuk data yang benar", () => {
    const result = policySchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it("harus gagal jika hargaHarian < (minDurasiJam * hargaPerJam)", () => {
    const invalid = { ...validData, hargaHarian: 50000 };
    const result = policySchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes("hargaHarian"));
      expect(issue?.message).toContain("Harga harian tidak boleh lebih murah");
    }
  });

  it("harus gagal jika jamTutup lebih awal atau sama dengan jamBuka", () => {
    const invalid = { ...validData, jamBuka: "20:00", jamTutup: "08:00" };
    const result = policySchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes("jamTutup"));
      expect(issue?.message).toContain("Jam tutup harus lebih lambat");
    }
  });

  it("harus gagal jika nominalPerBlok denda membuat denda per jam menjadi 0", () => {
    const invalid = {
      ...validData,
      dendaTier: { ...validData.dendaTier, nominalPerBlok: 0 },
    };
    const result = policySchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes("nominalPerBlok"));
      expect(issue?.message).toContain("Denda per jam tidak boleh nol");
    }
  });

  it("harus gagal jika changeReason kurang dari 5 karakter", () => {
    const invalid = { ...validData, changeReason: "abc" };
    const result = policySchema.safeParse(invalid);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes("changeReason"));
      expect(issue?.message).toContain("minimal 5 karakter");
    }
  });

  it("harus memunculkan peringatan (issue) jika denda per jam < hargaPerJam", () => {
    const warningData = {
      ...validData,
      hargaPerJam: 20000,
      dendaTier: { ...validData.dendaTier, nominalPerBlok: 1000 },
    };
    const result = policySchema.safeParse(warningData);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.message.includes("Peringatan"));
      expect(issue).toBeDefined();
    }
  });
});
