import { describe, it, expect, vi, beforeEach } from "vitest";

const mockFindFirst = vi.fn();
const mockHeaders = vi.fn();
const mockRateLimit = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    booking: {
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
    },
  },
}));

vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));

import { cekBookingSchema, normalizeNoHp } from "@/lib/zod-schemas";
import { lookupBooking } from "@/server/actions/booking";

describe("TRK-001: normalizeNoHp", () => {
  it("menormalisasi awalan +62 menjadi 08", () => {
    expect(normalizeNoHp("+62 812-3456-7890")).toBe("081234567890");
  });

  it("menormalisasi awalan 62 menjadi 08", () => {
    expect(normalizeNoHp("6281234567890")).toBe("081234567890");
  });

  it("mempertahankan format 08 dan menghapus pemisah non-digit", () => {
    expect(normalizeNoHp("0812-3456-789")).toBe("08123456789");
  });

  it("menghapus karakter non-digit pada input invalid tanpa crash", () => {
    expect(normalizeNoHp("abc-123")).toBe("123");
  });

  it("mengembalikan string kosong untuk input kosong", () => {
    expect(normalizeNoHp("")).toBe("");
  });
});

describe("TRK-001: cekBookingSchema", () => {
  it("lolos untuk kodeBooking dan noHp yang valid", () => {
    const parsed = cekBookingSchema.safeParse({
      kodeBooking: "RMJ-9A2B3C",
      noHp: "081234567890",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.kodeBooking).toBe("RMJ-9A2B3C");
      expect(parsed.data.noHp).toBe("081234567890");
    }
  });

  it("menormalisasi kodeBooking lowercase dan spasi", () => {
    const parsed = cekBookingSchema.safeParse({
      kodeBooking: "  rmj-9a2b3c  ",
      noHp: "081234567890",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.kodeBooking).toBe("RMJ-9A2B3C");
    }
  });

  it("menolak format kodeBooking yang salah", () => {
    for (const bad of ["ABC123", "RMJ-ABC", "RMJ-ABC123DEF", ""]) {
      const parsed = cekBookingSchema.safeParse({
        kodeBooking: bad,
        noHp: "081234567890",
      });
      expect(parsed.success).toBe(false);
    }
  });

  it("menolak kodeBooking yang mengandung huruf terlarang Crockford (I, L, O, U)", () => {
    for (const bad of ["RMJ-I23456", "RMJ-L23456", "RMJ-O23456", "RMJ-U23456"]) {
      const parsed = cekBookingSchema.safeParse({
        kodeBooking: bad,
        noHp: "081234567890",
      });
      expect(parsed.success).toBe(false);
    }
  });

  it("menormalisasi noHp +62, 62, dan 08 ke format 08...", () => {
    for (const hp of ["+6281234567890", "6281234567890", "081234567890"]) {
      const parsed = cekBookingSchema.safeParse({
        kodeBooking: "RMJ-9A2B3C",
        noHp: hp,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.noHp).toBe("081234567890");
      }
    }
  });

  it("menolak noHp bukan angka atau panjang tidak sesuai", () => {
    for (const badHp of ["bukan-angka", "08123", "0812345678901234"]) {
      const parsed = cekBookingSchema.safeParse({
        kodeBooking: "RMJ-9A2B3C",
        noHp: badHp,
      });
      expect(parsed.success).toBe(false);
    }
  });
});

describe("TRK-001: lookupBooking Server Action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHeaders.mockResolvedValue({
      get: (name: string) => (name === "x-forwarded-for" ? "127.0.0.1" : null),
    });
    mockRateLimit.mockResolvedValue({
      ok: true,
      remaining: 9,
      resetAt: Date.now() + 60_000,
    });
  });

  it("mengembalikan BookingLookupResult tanpa data sensitif jika kode + HP cocok", async () => {
    const mulai = new Date("2026-12-26T02:00:00.000Z");
    const selesai = new Date("2026-12-27T02:00:00.000Z");

    mockFindFirst.mockResolvedValue({
      kodeBooking: "RMJ-9A2B3C",
      status: "PENDING",
      mulai,
      selesai,
      totalHarga: 150000,
      dpNominal: 45000,
      depositNominal: 200000,
      unit: {
        tipe: "Honda Scoopy",
        platNomor: "AB 5678 CD",
      },
    });

    const res = await lookupBooking({
      kodeBooking: "rmj-9a2b3c",
      noHp: "+6281234567890",
    });

    expect(res).toEqual({
      ok: true,
      data: {
        kodeBooking: "RMJ-9A2B3C",
        status: "PENDING",
        mulai: mulai.toISOString(),
        selesai: selesai.toISOString(),
        totalHarga: 150000,
        dpNominal: 45000,
        depositNominal: 200000,
        unit: {
          tipe: "Honda Scoopy",
          platNomor: "AB 5678 CD",
        },
      },
    });

    if (res.ok) {
      const serialized = JSON.stringify(res.data);
      expect(serialized).not.toContain("ktpUrl");
      expect(serialized).not.toContain("simUrl");
      expect(serialized).not.toContain("email");
      expect(serialized).not.toContain("customerId");
    }

    // Pastikan query Prisma memakai projection select eksplisit dan AND dalam satu query
    expect(mockFindFirst).toHaveBeenCalledTimes(1);
    expect(mockFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          kodeBooking: "RMJ-9A2B3C",
          customer: { noHp: "081234567890" },
        },
      })
    );
  });

  it("mengembalikan BOOKING_TIDAK_DITEMUKAN yang identik untuk kode benar+HP salah, kode salah+HP benar, dan keduanya salah", async () => {
    mockFindFirst.mockResolvedValue(null);

    const resHpSalah = await lookupBooking({
      kodeBooking: "RMJ-9A2B3C",
      noHp: "081299999999",
    });
    const resKodeSalah = await lookupBooking({
      kodeBooking: "RMJ-ZZZZZZ",
      noHp: "081234567890",
    });
    const resKeduanyaSalah = await lookupBooking({
      kodeBooking: "RMJ-ZZZZZZ",
      noHp: "081299999999",
    });

    expect(resHpSalah).toEqual({ ok: false, error: "BOOKING_TIDAK_DITEMUKAN" });
    expect(resKodeSalah).toEqual(resHpSalah);
    expect(resKeduanyaSalah).toEqual(resHpSalah);
  });

  it("mengembalikan INVALID_INPUT jika input gagal validasi zod", async () => {
    const res = await lookupBooking({
      kodeBooking: "INVALID",
      noHp: "081234567890",
    });
    expect(res).toEqual({ ok: false, error: "INVALID_INPUT" });
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  it("mengembalikan TERLALU_BANYAK_PERCOBAAN jika rate limit terlampaui", async () => {
    mockRateLimit.mockResolvedValue({
      ok: false,
      remaining: 0,
      resetAt: Date.now() + 60_000,
    });

    const res = await lookupBooking({
      kodeBooking: "RMJ-9A2B3C",
      noHp: "081234567890",
    });

    expect(res).toEqual({ ok: false, error: "TERLALU_BANYAK_PERCOBAAN" });
    expect(mockFindFirst).not.toHaveBeenCalled();
  });
});
