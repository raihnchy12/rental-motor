import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { createBooking } from "@/server/actions/booking";
import { prisma } from "@/lib/prisma";
import { resolvePolicy } from "@/lib/policy";
import { cekBentrok } from "@/lib/availability";
import { validateBookingWindow, hitungHarga } from "@/lib/pricing";

// --- MOCK DEPENDENCIES ---
vi.mock("@/lib/prisma", () => ({
  prisma: {
    systemSetting: { findUnique: vi.fn() },
    customer: { findUnique: vi.fn() },
    unit: { findUnique: vi.fn() },
    booking: { count: vi.fn() },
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
  booking: { count: Mock };
  $transaction: Mock;
};
const mResolvePolicy = resolvePolicy as unknown as Mock;
const mCekBentrok = cekBentrok as unknown as Mock;
const mValidateBookingWindow = validateBookingWindow as unknown as Mock;
const mHitungHarga = hitungHarga as unknown as Mock;

describe("createBooking Guards (BKG-004)", () => {
  const baseInput = {
    unitId: "unit-1",
    nama: "Budi",
    noHp: "081234567890",
    email: "budi@example.com",
    mulai: new Date().toISOString(),
    selesai: new Date(Date.now() + 86400000).toISOString(),
    denganAntarJemput: false,
    ktpFileKey: "ktp.jpg",
    simFileKey: "sim.jpg",
    setujuSK: true,
    turnstileToken: "dummy",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Default mock untuk jalur sukses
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
  });

  it("harus menolak jika customer di-blacklist", async () => {
    mPrisma.customer.findUnique.mockResolvedValue({
      id: "cust-1",
      isBlacklisted: true,
    });

    const result = await createBooking(baseInput);
    expect(result).toEqual({ ok: false, error: "TIDAK_DAPAT_DIPROSES" });
  });

  it("harus menolak jika unit MAINTENANCE atau dihapus", async () => {
    mPrisma.unit.findUnique.mockResolvedValue({
      id: "unit-1",
      status: "MAINTENANCE",
      deletedAt: null,
    });

    const result = await createBooking(baseInput);
    expect(result).toEqual({ ok: false, error: "UNIT_TIDAK_TERSEDIA" });
  });

  it("harus menolak jika pelanggan punya >= 2 booking PENDING", async () => {
    mPrisma.customer.findUnique.mockResolvedValue({
      id: "cust-1",
      isBlacklisted: false,
    });
    mPrisma.booking.count.mockResolvedValue(2); // Batas maksimal

    const result = await createBooking(baseInput);
    expect(result).toEqual({ ok: false, error: "TERLALU_BANYAK_PENDING" });
  });

  it("harus menolak jika jadwal tidak valid (misal < minimal jam)", async () => {
    mValidateBookingWindow.mockReturnValue({
      ok: false,
      errors: ["Durasi kurang"],
      biayaLuarJam: 0,
    });

    const result = await createBooking(baseInput);
    expect(result).toEqual({
      ok: false,
      error: "JADWAL_TIDAK_VALID",
      message: "Durasi kurang",
    });
  });

  it("harus menolak jika cekBentrok mendeteksi bentrok", async () => {
    mCekBentrok.mockResolvedValue({ bentrok: true, alasan: "BOOKING" });

    const result = await createBooking(baseInput);
    expect(result).toEqual({
      ok: false,
      error: "SLOT_BENTROK",
      reason: "BOOKING",
    });
  });
});
