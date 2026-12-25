import { describe, it, expect } from "vitest";
import { generateKode } from "@/lib/utils";

describe("Generator Kode Booking (BKG-006)", () => {
  it("harus memiliki format RMJ-XXXXXX (6 karakter)", () => {
    const kode = generateKode();
    expect(kode).toMatch(/^RMJ-[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(kode.length).toBe(10);
  });

  it("tidak boleh mengandung karakter terlarang (I, L, O, U)", () => {
    for (let i = 0; i < 100; i++) {
      const kode = generateKode();
      const charsOnly = kode.replace("RMJ-", "");
      expect(charsOnly).not.toMatch(/[ILOU]/);
    }
  });

  it("harus menghasilkan 10.000 kode tanpa duplikat", () => {
    const set = new Set<string>();
    const TOTAL = 10000;

    for (let i = 0; i < TOTAL; i++) {
      set.add(generateKode());
    }

    // Jika ada duplikat, ukuran Set akan kurang dari TOTAL
    expect(set.size).toBe(TOTAL);
  });
});
