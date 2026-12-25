import { describe, it, expect } from "vitest";
import { formatWIB, parseWIBToUTC, toWIBInput, wibDayBounds, wibHm } from "@/lib/utils";

describe("Helper Waktu WIB (AVL-006)", () => {
  // ============================================================
  // KONVERSI DUA ARAH
  // ============================================================
  describe("parseWIBToUTC & toWIBInput", () => {
    it("konversi WIB -> UTC benar", () => {
      // 08:30 WIB = 01:30 UTC
      const utc = parseWIBToUTC("2026-12-10T08:30");
      expect(utc.toISOString()).toBe("2026-12-10T01:30:00.000Z");
    });

    it("konversi UTC -> WIB input string benar", () => {
      const utc = new Date("2026-12-10T01:30:00.000Z");
      expect(toWIBInput(utc)).toBe("2026-12-10T08:30");
    });

    it("konversi dua arah menghasilkan nilai identik", () => {
      const original = "2026-12-10T08:30";
      const utc = parseWIBToUTC(original);
      const back = toWIBInput(utc);
      expect(back).toBe(original);
    });
  });

  // ============================================================
  // BATAS TENGAH MALAM
  // ============================================================
  describe("batas tengah malam", () => {
    it("00:00 WIB tanggal 1 Jan 2027 = 17:00 UTC tanggal 31 Des 2026", () => {
      const utc = parseWIBToUTC("2027-01-01T00:00");
      expect(utc.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    });

    it("sebaliknya: 17:00 UTC = 00:00 WIB hari berikutnya", () => {
      const utc = new Date("2026-12-31T17:00:00.000Z");
      expect(toWIBInput(utc)).toBe("2027-01-01T00:00");
    });

    it("wibDayBounds menghasilkan start/end yang benar", () => {
      // 15 Jan 2027 12:00 WIB
      const d = new Date("2027-01-15T12:00:00+07:00");
      const bounds = wibDayBounds(d);

      expect(bounds.start.toISOString()).toBe("2027-01-14T17:00:00.000Z"); // 00:00 WIB
      expect(bounds.end.toISOString()).toBe("2027-01-15T16:59:59.999Z"); // 23:59:59.999 WIB
    });
  });

  // ============================================================
  // AKHIR BULAN
  // ============================================================
  describe("tanggal akhir bulan", () => {
    it("31 Des 2026 23:30 WIB = 31 Des 2026 16:30 UTC", () => {
      const utc = parseWIBToUTC("2026-12-31T23:30");
      expect(utc.toISOString()).toBe("2026-12-31T16:30:00.000Z");
    });

    it("28 Feb 2027 23:59 WIB = 28 Feb 2027 16:59 UTC", () => {
      const utc = parseWIBToUTC("2027-02-28T23:59");
      expect(utc.toISOString()).toBe("2027-02-28T16:59:00.000Z");
    });
  });

  // ============================================================
  // INPUT TIDAK VALID
  // ============================================================
  describe("input tidak valid", () => {
    it("parseWIBToUTC melempar error untuk string kosong", () => {
      expect(() => parseWIBToUTC("")).toThrow("String waktu kosong");
    });

    it("parseWIBToUTC melempar error untuk format ngawur", () => {
      expect(() => parseWIBToUTC("bukan-tanggal-valid")).toThrow("Format waktu tidak valid");
    });

    it("toWIBInput menghasilkan string kosong untuk Date invalid", () => {
      expect(toWIBInput(new Date("invalid"))).toBe("");
    });
  });

  // ============================================================
  // HELPER FORMAT LAINNYA
  // ============================================================
  describe("formatWIB & wibHm", () => {
    it("formatWIB menghasilkan string yang bisa dibaca", () => {
      // 10 Des 2026 08:30 WIB
      const utc = new Date("2026-12-10T01:30:00.000Z");
      const formatted = formatWIB(utc);
      expect(formatted).toContain("10");
      expect(formatted).toContain("Des");
      expect(formatted).toContain("08.30"); // Intl id-ID menggunakan titik
    });

    it("wibHm menghasilkan HH:mm dengan padding", () => {
      const utc = new Date("2026-12-10T01:30:00.000Z"); // 08:30 WIB
      expect(wibHm(utc)).toBe("08:30");

      const utc2 = new Date("2026-12-10T17:05:00.000Z"); // 00:05 WIB besoknya
      expect(wibHm(utc2)).toBe("00:05");
    });
  });
});
