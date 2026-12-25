import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";

// FIX: Jangan import cekBentrok di sini, agar prisma.ts tidak dieksekusi sebelum DATABASE_URL di-set.
let cekBentrok: typeof import("@/lib/availability").cekBentrok;
let getBlockedRanges: typeof import("@/lib/availability").getBlockedRanges;

vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user_test", role: "OWNER" } }),
}));

let container: StartedPostgreSqlContainer;
let prisma: typeof import("@/lib/prisma").prisma;

let unitId: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16").start();
  process.env.DATABASE_URL = container.getConnectionUri();

  execSync("pnpm prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
    stdio: "pipe",
  });

  prisma = (await import("@/lib/prisma")).prisma;

  // FIX: Dynamic import setelah DATABASE_URL siap
  const availabilityMod = await import("@/lib/availability");
  cekBentrok = availabilityMod.cekBentrok;
  getBlockedRanges = availabilityMod.getBlockedRanges;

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
    data: { platNomor: "AB 1234 CD", tipe: "Matic", slug: "matic-ab-1234-cd", status: "READY" },
  });
  unitId = unit.id;
}, 60_000);

afterAll(async () => {
  function isPgTermination(err: unknown): boolean {
    // FIX: Ganti (err as any) dengan casting yang aman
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

describe("Availability Check (BLK-003)", () => {
  it("harus BENTROK jika unit MAINTENANCE", async () => {
    await prisma.unit.update({ where: { id: unitId }, data: { status: "MAINTENANCE" } });
    const res = await cekBentrok(unitId, d("2026-12-20T00:00:00Z"), d("2026-12-21T00:00:00Z"));
    expect(res).toEqual({ bentrok: true, alasan: "MAINTENANCE" });
    await prisma.unit.update({ where: { id: unitId }, data: { status: "READY" } });
  });

  it("harus BENTROK jika unit sudah di-soft delete", async () => {
    await prisma.unit.update({ where: { id: unitId }, data: { deletedAt: new Date() } });
    const res = await cekBentrok(unitId, d("2026-12-20T00:00:00Z"), d("2026-12-21T00:00:00Z"));
    expect(res).toEqual({ bentrok: true, alasan: "UNIT_TIDAK_AKTIF" });
    await prisma.unit.update({ where: { id: unitId }, data: { deletedAt: null } });
  });

  it("harus BENTROK jika bertabrakan dengan Blackout", async () => {
    await prisma.blackout.create({
      data: {
        unitId,
        mulai: d("2026-12-20T00:00:00Z"),
        selesai: d("2026-12-22T00:00:00Z"),
        alasan: "Servis",
      },
    });
    const res = await cekBentrok(unitId, d("2026-12-21T00:00:00Z"), d("2026-12-23T00:00:00Z"));
    expect(res).toEqual({ bentrok: true, alasan: "BLACKOUT" });
  });

  it("harus BENTROK jika bertabrakan dengan Booking aktif", async () => {
    await prisma.customer.create({
      data: { id: "cust_1", noHp: "08123456789", nama: "Budi" },
    });
    await prisma.booking.create({
      data: {
        kodeBooking: "RMJ-TEST01",
        unitId,
        customerId: "cust_1",
        mulai: d("2026-12-25T00:00:00Z"),
        selesai: d("2026-12-26T00:00:00Z"),
        bufferSampai: d("2026-12-26T02:00:00Z"), // +2 jam buffer
        status: "CONFIRMED",
        hargaDasar: 100000,
        diskon: 0,
        totalHarga: 100000,
        dpNominal: 30000,
        depositNominal: 0,
        policySnapshot: {},
        policyVersionId: "pol_1", // Dummy
      },
    });

    const res1 = await cekBentrok(unitId, d("2026-12-25T12:00:00Z"), d("2026-12-27T00:00:00Z"));
    expect(res1).toEqual({ bentrok: true, alasan: "BOOKING" });

    const res2 = await cekBentrok(unitId, d("2026-12-26T01:00:00Z"), d("2026-12-27T00:00:00Z"));
    expect(res2).toEqual({ bentrok: true, alasan: "BOOKING" });

    const res3 = await cekBentrok(unitId, d("2026-12-26T02:00:00Z"), d("2026-12-27T00:00:00Z"));
    expect(res3).toEqual({ bentrok: false, alasan: null });
  });

  it("harus TIDAK BENTROK (aman) jika jadwal kosong", async () => {
    const res = await cekBentrok(unitId, d("2027-01-01T00:00:00Z"), d("2027-01-02T00:00:00Z"));
    expect(res).toEqual({ bentrok: false, alasan: null });
  });

  it("getBlockedRanges harus mengembalikan gabungan booking & blackout", async () => {
    const from = d("2026-12-20T00:00:00Z");
    const to = d("2026-12-31T00:00:00Z");

    const ranges = await getBlockedRanges(unitId, from, to);

    expect(ranges.length).toBe(2);
    expect(ranges[0]?.alasan).toBe("BLACKOUT");
    expect(ranges[1]?.alasan).toBe("BOOKING");
    expect(ranges[1]?.kode).toBe("RMJ-TEST01");
  });
});
