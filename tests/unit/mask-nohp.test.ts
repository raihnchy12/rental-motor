import { describe, it, expect } from "vitest";
import { maskNoHp } from "@/lib/utils";

describe("maskNoHp (SUC-004)", () => {
  it("mask 11-char format (contoh di AC)", () => {
    expect(maskNoHp("08123456789")).toBe("0812****789");
  });

  it("mask 12-char format", () => {
    expect(maskNoHp("081234567890")).toBe("0812*****890");
  });

  it("mask 10-char format (min per regex ^08\\d{8,11}$)", () => {
    expect(maskNoHp("0812345678")).toBe("0812***678");
  });

  it("mask 13-char format (max per regex)", () => {
    expect(maskNoHp("0812345678901")).toBe("0812******901");
  });

  it("strip non-digit sebelum mask (spasi/tanda hubung/plus)", () => {
    expect(maskNoHp("0812-3456-789")).toBe("0812****789");
    expect(maskNoHp("+62 812 3456 7890")).toBe("6281******890");
    expect(maskNoHp("0812 3456 789")).toBe("0812****789");
  });

  it("return — untuk null / undefined / empty", () => {
    expect(maskNoHp(null)).toBe("—");
    expect(maskNoHp(undefined)).toBe("—");
    expect(maskNoHp("")).toBe("—");
  });

  it("return as-is untuk input sangat pendek (< 7 digit)", () => {
    expect(maskNoHp("12345")).toBe("12345");
    expect(maskNoHp("081")).toBe("081");
  });

  it("return — untuk input hanya non-digit", () => {
    expect(maskNoHp("---")).toBe("—");
    expect(maskNoHp("abc")).toBe("—");
  });
});
