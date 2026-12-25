import { describe, it, expect } from "vitest";
import { formatCountdown } from "@/lib/countdown";

describe("formatCountdown (SUC-002)", () => {
  it("mengembalikan 00:00 untuk nilai nol atau negatif", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-1000)).toBe("00:00");
    expect(formatCountdown(-999999)).toBe("00:00");
  });

  it("format detik saja untuk < 1 menit", () => {
    expect(formatCountdown(1000)).toBe("1 detik");
    expect(formatCountdown(5000)).toBe("5 detik");
    expect(formatCountdown(59000)).toBe("59 detik");
  });

  it("format menit + detik untuk < 1 jam", () => {
    expect(formatCountdown(60000)).toBe("1 menit 0 detik");
    expect(formatCountdown(95000)).toBe("1 menit 35 detik");
    expect(formatCountdown(3599000)).toBe("59 menit 59 detik");
  });

  it("format jam + menit untuk >= 1 jam", () => {
    expect(formatCountdown(3600000)).toBe("1 jam 0 menit");
    expect(formatCountdown(3660000)).toBe("1 jam 1 menit");
    expect(formatCountdown(7200000)).toBe("2 jam 0 menit");
  });

  it("menangani nilai besar (24 jam)", () => {
    expect(formatCountdown(24 * 3600000)).toBe("24 jam 0 menit");
  });

  it("floor ke detik terdekat (bukan round)", () => {
    // 1500ms → floor ke 1 detik (bukan 2)
    expect(formatCountdown(1500)).toBe("1 detik");
    // 999ms → floor ke 0 detik
    expect(formatCountdown(999)).toBe("0 detik");
  });
});
