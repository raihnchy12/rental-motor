import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";

// Mock Auth agar fungsi Server Action bisa dipanggil
vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({
    user: { id: "user_test", role: "OWNER", email: "test@test.com", name: "Test" },
  }),
}));

// Mock next/cache karena revalidatePath tidak bisa dipanggil di luar Next.js context
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

let container: StartedPostgreSqlContainer;
let prisma: typeof import("@/lib/prisma").prisma;
let cekBentrok: typeof import("@/lib/availability").cekBentrok;
let upsertBlackout: typeof import("@/server/actions/unit").upsertBlackout;

let unitId: string;
let customerId: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16").start();
  process.env.DATABASE_URL = container.getConnectionUri();

  execSync("pnpm prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
    stdio: "pipe",
  });

  prisma = (await import("@/lib/prisma")).prisma;

  // Dynamic import setelah env siap
  cekBentrok = (await import("@/lib/availability")).cekBentrok;
  upsertBlackout = (await import("@/server/actions/unit")).upsertBlackout;

  // Seed Data Awal
  await prisma.user.create({
    data: {
      id: "user_test",
      email: "test@test.com",
      nama: "Test",
      passwordHash: "x",
      role: "OWNER",
    },
  });

  const unit = await prisma.unit.create({
    data: { platNomor: "AB 1234 EF", tipe: "Bebek", slug: "bebek-ab-1234-ef", status: "READY" },
  });
  unitId = unit.id;

  const customer = await prisma.customer.create({
    data: { noHp: "0899999999", nama: "Pelanggan Uji" },
  });
  customerId = customer.id;
}, 60_000);

afterAll(async () => {
  function isPgTermination(err: unknown): boolean {
    return (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "57P01"
    );
  }
  const swallow = (e: unknown) => {
    if (!isPgTermination(e)) throw e;
  };
  process.on("uncaughtException", swallow);
  process.on("unhandledRejection", swallow);
  try {
    await prisma?.$disconnect();
    await new Promise((r) => setTimeout(r, 500));
    await container?.stop();
  } finally {
    process.off("uncaughtException", swallow);
    process.off("unhandledRejection", swallow);
  }
}, 30_000);

function d(iso: string) {
  return new Date(iso);
}

describe("Blackout Integration Tests (BLK-004)", () => {
  it("(1) Booking pada rentang tumpang tindih blackout -> cekBentrok {bentrok:true, alasan:'BLACKOUT'}", async () => {
    // Buat blackout: 20 Des 08:00 s/d 22 Des 08:00
    const res = await upsertBlackout({
      unitId,
      mulai: "2026-12-20T08:00",
      selesai: "2026-12-22T08:00",
      alasan: "Servis besar",
    });

    expect(res.ok).toBe(true);
    // Variabel blackoutId dihapus karena tidak diperlukan di skenario selanjutnya

    // Coba sewa 21 Des (di tengah blackout)
    const cek = await cekBentrok(unitId, d("2026-12-21T00:00:00Z"), d("2026-12-21T12:00:00Z"));
    expect(cek).toEqual({ bentrok: true, alasan: "BLACKOUT" });
  });

  it("(2) Tepat setelah blackout selesai -> tidak bentrok", async () => {
    // Blackout selesai 22 Des 08:00. Coba sewa mulai 22 Des 08:00 tepat.
    const cek = await cekBentrok(unitId, d("2026-12-22T08:00:00Z"), d("2026-12-23T00:00:00Z"));
    expect(cek).toEqual({ bentrok: false, alasan: null });
  });

  it("(3) Membuat blackout di atas booking aktif ditolak oleh upsertBlackout", async () => {
    // Buat booking CONFIRMED: 25 Des 10:00 s/d 26 Des 10:00 + buffer 2 jam (s/d 12:00)
    await prisma.booking.create({
      data: {
        kodeBooking: "RMJ-BLK04",
        unitId,
        customerId,
        mulai: d("2026-12-25T10:00:00Z"),
        selesai: d("2026-12-26T10:00:00Z"),
        bufferSampai: d("2026-12-26T12:00:00Z"),
        status: "CONFIRMED",
        hargaDasar: 150000,
        diskon: 0,
        totalHarga: 150000,
        dpNominal: 50000,
        depositNominal: 0,
        policySnapshot: {},
        policyVersionId: "pol_dummy",
      },
    });

    // Coba blackout di tanggal yang sama (25 Des 12:00 s/d 25 Des 18:00)
    const res = await upsertBlackout({
      unitId,
      mulai: "2026-12-25T12:00",
      selesai: "2026-12-25T18:00",
      alasan: "Coba tabrak booking",
    });

    // Harus ditolak
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe("BENTROK_BOOKING");
      // Pastikan kode bookingnya disebutkan
      if ("bookings" in res && res.bookings) {
        expect(res.bookings).toContain("RMJ-BLK04");
      }
    }
  });

  it("(4) Unit MAINTENANCE selalu bentrok (cekBentrok)", async () => {
    // Set status unit ke MAINTENANCE
    await prisma.unit.update({
      where: { id: unitId },
      data: { status: "MAINTENANCE" },
    });

    // Cek jadwal apapun (misal: 10 Jan 2027)
    const cek = await cekBentrok(unitId, d("2027-01-10T00:00:00Z"), d("2027-01-11T00:00:00Z"));
    expect(cek).toEqual({ bentrok: true, alasan: "MAINTENANCE" });

    // Kembalikan ke READY
    await prisma.unit.update({ where: { id: unitId }, data: { status: "READY" } });
  });
});
