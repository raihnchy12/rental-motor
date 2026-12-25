import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { createBooking } from "@/server/actions/booking";
import { prisma } from "@/lib/prisma";
import { resolvePolicy } from "@/lib/policy";
import { cekBentrok } from "@/lib/availability";
import { validateBookingWindow, hitungHarga } from "@/lib/pricing";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    systemSetting: { findUnique: vi.fn() },
    customer: { findUnique: vi.fn() },
    unit: { findUnique: vi.fn() },
    booking: { count: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/policy", () => ({ resolvePolicy: vi.fn() }));
vi.mock("@/lib/availability", () => ({ cekBentrok: vi.fn() }));
vi.mock("@/lib/pricing", () => ({
  validateBookingWindow: vi.fn(),
  hitungHarga: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/turnstile", () => ({
  verifyTurnstile: vi.fn().mockResolvedValue(true),
}));

// Cast mock references sekali di sini agar bisa dipakai tanpa `as any` inline
const mPrisma = prisma as unknown as {
  systemSetting: { findUnique: Mock };
  customer: { findUnique: Mock };
  unit: { findUnique: Mock };
  booking: { count: Mock; findFirst: Mock; create: Mock };
  $transaction: Mock;
};
const mResolvePolicy = resolvePolicy as unknown as Mock;
const mCekBentrok = cekBentrok as unknown as Mock;
const mValidateBookingWindow = validateBookingWindow as unknown as Mock;
const mHitungHarga = hitungHarga as unknown as Mock;

describe("Idempotency Booking (BKG-007)", () => {
  const baseInput = {
    unitId: "unit-1",
    nama: "Budi",
    noHp: "081234567890",
    email: "budi@example.com",
    mulai: "2026-12-10T08:00:00.000Z",
    selesai: "2026-12-11T08:00:00.000Z",
    denganAntarJemput: false,
    ktpFileKey: "ktp.jpg",
    simFileKey: "sim.jpg",
    setujuSK: true,
    turnstileToken: "dummy",
    idempotencyKey: "some-uuid-1234",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mPrisma.systemSetting.findUnique.mockResolvedValue({ value: false });
    mPrisma.customer.findUnique.mockResolvedValue(null);
    mPrisma.unit.findUnique.mockResolvedValue({
      id: "unit-1",
      tipe: "Matic",
      status: "READY",
      deletedAt: null,
    });
    mResolvePolicy.mockResolvedValue({ id: "pol-1", bufferJam: 2 });
    mValidateBookingWindow.mockReturnValue({
      ok: true,
      errors: [],
      biayaLuarJam: 0,
    });
    mHitungHarga.mockReturnValue({
      hargaDasar: 100000,
      diskon: 0,
      total: 100000,
    });
    mCekBentrok.mockResolvedValue({ bentrok: false });
    mPrisma.booking.count.mockResolvedValue(0);
  });

  it("harus mengembalikan kode yang sama jika request identik masuk dua kali", async () => {
    // 1. Simulasikan booking pertama berhasil masuk ke DB
    mPrisma.booking.findFirst.mockResolvedValue({ kodeBooking: "RMJ-EXIST" });

    // 2. Panggil createBooking
    const result = await createBooking(baseInput);

    // 3. Ekspektasi: Mengembalikan OK dengan kode yang sudah ada, TANPA memanggil prisma.$transaction
    expect(result).toEqual({ ok: true, kode: "RMJ-EXIST" });
    expect(mPrisma.$transaction).not.toHaveBeenCalled();
  });
});
