import { describe, it, expect } from "vitest";
import { buildDPConfirmationMessage, buildWhatsAppLink } from "@/lib/whatsapp";

describe("buildDPConfirmationMessage (SUC-003)", () => {
  it("format multi-line sesuai template", () => {
    const msg = buildDPConfirmationMessage({
      kodeBooking: "RMJ-H7H6VN",
      nama: "raihan12 hann",
      totalHarga: 175000,
      dpNominal: 52500,
    });
    expect(msg).toBe(
      [
        "Halo, saya ingin konfirmasi DP booking",
        "Kode Booking: RMJ-H7H6VN",
        "Atas Nama: raihan12 hann",
        "DP: Rp 52.500",
        "Total Harga: Rp 175.000",
      ].join("\n")
    );
  });

  it("jumlah baris = 5 (multi-line)", () => {
    const msg = buildDPConfirmationMessage({
      kodeBooking: "RMJ-A1B2C3",
      nama: "Budi",
      totalHarga: 150000,
      dpNominal: 45000,
    });
    const lines = msg.split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("Halo, saya ingin konfirmasi DP booking");
    expect(lines[1]).toBe("Kode Booking: RMJ-A1B2C3");
    expect(lines[2]).toBe("Atas Nama: Budi");
    expect(lines[3]).toBe("DP: Rp 45.000");
    expect(lines[4]).toBe("Total Harga: Rp 150.000");
  });

  it("nilai nol diformat benar", () => {
    const msg = buildDPConfirmationMessage({
      kodeBooking: "RMJ-TEST",
      nama: "Test",
      totalHarga: 0,
      dpNominal: 0,
    });
    expect(msg).toContain("DP: Rp 0");
    expect(msg).toContain("Total Harga: Rp 0");
  });

  it("nilai besar dengan pemisah ribuan titik", () => {
    const msg = buildDPConfirmationMessage({
      kodeBooking: "RMJ-XYZ123",
      nama: "Ahmad Fauzi",
      totalHarga: 3600000,
      dpNominal: 1080000,
    });
    expect(msg).toContain("DP: Rp 1.080.000");
    expect(msg).toContain("Total Harga: Rp 3.600.000");
  });

  it("nama dengan spasi dan gelar", () => {
    const msg = buildDPConfirmationMessage({
      kodeBooking: "RMJ-Q1W2E3",
      nama: "Dr. Ir. Bambang Wijoyo",
      totalHarga: 500000,
      dpNominal: 150000,
    });
    expect(msg).toContain("Atas Nama: Dr. Ir. Bambang Wijoyo");
  });
});

describe("buildWhatsAppLink (SUC-003)", () => {
  it("menghasilkan URL wa.me dengan pesan ter-encode", () => {
    const link = buildWhatsAppLink({
      phoneNumber: "6281234567890",
      message: "Halo, saya ingin konfirmasi DP.",
    });
    expect(link).toBe("https://wa.me/6281234567890?text=Halo%2C%20saya%20ingin%20konfirmasi%20DP.");
  });

  it("newline ter-encode jadi %0A", () => {
    const link = buildWhatsAppLink({
      phoneNumber: "6281234567890",
      message: "Baris 1\nBaris 2\nBaris 3",
    });
    expect(link).toBe("https://wa.me/6281234567890?text=Baris%201%0ABaris%202%0ABaris%203");
  });

  it("normalisasi nomor dengan spasi/tanda hubung → hanya digit", () => {
    const link = buildWhatsAppLink({
      phoneNumber: "+62 812-3456-7890",
      message: "test",
    });
    expect(link).toBe("https://wa.me/6281234567890?text=test");
  });

  it("nomor format lokal 0xxx → convert ke 62xxx", () => {
    const link = buildWhatsAppLink({
      phoneNumber: "081234567890",
      message: "test",
    });
    expect(link).toBe("https://wa.me/6281234567890?text=test");
  });

  it("nomor sudah 62xxx → tidak diubah", () => {
    const link = buildWhatsAppLink({
      phoneNumber: "6281234567890",
      message: "test",
    });
    expect(link).toBe("https://wa.me/6281234567890?text=test");
  });

  it("return null jika nomor kosong / null / undefined", () => {
    expect(buildWhatsAppLink({ phoneNumber: "", message: "test" })).toBeNull();
    expect(buildWhatsAppLink({ phoneNumber: null, message: "test" })).toBeNull();
    expect(buildWhatsAppLink({ phoneNumber: undefined, message: "test" })).toBeNull();
  });

  it("return null jika nomor hanya non-digit", () => {
    expect(buildWhatsAppLink({ phoneNumber: "---", message: "test" })).toBeNull();
  });
});
