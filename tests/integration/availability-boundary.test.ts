import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";

// Mock @/auth (agar tidak memuat env.ts)
vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user_test", role: "OWNER" } }),
}));

let container: StartedPostgreSqlContainer;
let prisma: typeof import("@/lib/prisma").prisma;
let cekBentrok: typeof import("@/lib/availability").cekBentrok;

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
  cekBentrok = (await import("@/lib/availability")).cekBentrok;

  // Seed User & Unit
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
    data: { platNomor: "AB 5555 BDY", tipe: "Matic", slug: "matic-ab-5555-bdy", status: "READY" },
  });
  unitId = unit.id;

  const customer = await prisma.customer.create({
    data: { noHp: "08111111111", nama: "Uji Batas" },
  });
  customerId = customer.id;

  // Seed booking A: mulai 10:00, selesai 14:00, buffer 2 jam → bufferSampai 16:00
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-BND01",
      unitId,
      customerId,
      mulai: new Date("2026-03-01T10:00:00.000Z"),
      selesai: new Date("2026-03-01T14:00:00.000Z"),
      bufferSampai: new Date("2026-03-01T16:00:00.000Z"),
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

describe("AVL-001: Batas [) pada cekBentrok", () => {
  it("booking baru mulai TEPAT di bufferSampai lama → TIDAK bentrok (batas eksklusif)", async () => {
    // Booking A: bufferSampai = 16:00. Booking baru mulai tepat 16:00.
    const res = await cekBentrok(
      unitId,
      new Date("2026-03-01T16:00:00.000Z"),
      new Date("2026-03-01T18:00:00.000Z")
    );
    expect(res).toEqual({ bentrok: false, alasan: null });
  });

  it("booking baru mulai 1ms SEBELUM bufferSampai lama → BENTROK", async () => {
    // Booking baru mulai 15:59:59.999 → masih menyentuh area booking A (buffer 15:59:59.999 < 16:00)
    const res = await cekBentrok(
      unitId,
      new Date("2026-03-01T15:59:59.999Z"),
      new Date("2026-03-01T18:00:00.000Z")
    );
    expect(res).toEqual({ bentrok: true, alasan: "BOOKING" });
  });

  it("booking baru berakhir TEPAT di mulai booking lama → TIDAK bentrok", async () => {
    // Booking A mulai 10:00. Booking baru selesai tepat 10:00 (bufferSampai = 10:00).
    const res = await cekBentrok(
      unitId,
      new Date("2026-03-01T08:00:00.000Z"),
      new Date("2026-03-01T10:00:00.000Z")
    );
    expect(res).toEqual({ bentrok: false, alasan: null });
  });

  it("booking baru berakhir 1ms SETELAH mulai booking lama → BENTROK", async () => {
    // Booking baru bufferSampai = 10:00:00.001 → menyentuh area booking A (mulai 10:00)
    const res = await cekBentrok(
      unitId,
      new Date("2026-03-01T08:00:00.000Z"),
      new Date("2026-03-01T10:00:00.001Z")
    );
    expect(res).toEqual({ bentrok: true, alasan: "BOOKING" });
  });

  it("excludeBookingId: mengecualikan booking sendiri saat cek extend", async () => {
    // Cari ID booking A
    const bookingA = await prisma.booking.findUnique({
      where: { kodeBooking: "RMJ-BND01" },
    });
    expect(bookingA).not.toBeNull();
    if (!bookingA) return;

    // Cek sewa di area yang sama dengan booking A, tapi KECUALIKAN booking A
    // → seharusnya TIDAK bentrok
    const res = await cekBentrok(
      unitId,
      new Date("2026-03-01T10:00:00.000Z"),
      new Date("2026-03-01T16:00:00.000Z"),
      { excludeBookingId: bookingA.id }
    );
    expect(res).toEqual({ bentrok: false, alasan: null });
  });
});
