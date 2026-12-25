import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";

vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "user_test", role: "OWNER" } }),
}));

let container: StartedPostgreSqlContainer;
let prisma: typeof import("@/lib/prisma").prisma;
let listAvailableUnits: typeof import("@/server/queries/availability").listAvailableUnits;

const unitIds: Record<string, string> = {};
let customerId: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16").start();
  process.env.DATABASE_URL = container.getConnectionUri();

  execSync("pnpm prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
    stdio: "pipe",
  });

  prisma = (await import("@/lib/prisma")).prisma;
  listAvailableUnits = (await import("@/server/queries/availability")).listAvailableUnits;

  // Seed User & Customer
  await prisma.user.create({
    data: {
      id: "user_test",
      email: "test@test.com",
      nama: "Test",
      passwordHash: "x",
      role: "OWNER",
    },
  });
  const customer = await prisma.customer.create({
    data: { noHp: "08122222222", nama: "Uji AVL-003" },
  });
  customerId = customer.id;

  // Seed 1 Global Policy
  await prisma.policy.create({
    data: {
      scope: "GLOBAL",
      scopeKey: null,
      version: 1,
      effectiveFrom: new Date("2025-01-01T00:00:00.000Z"),
      billingMode: "HYBRID",
      hargaPerJam: 10000,
      hargaHarian: 150000,
      minDurasiJam: 12,
      hargaMinimum: null,
      diskonMingguan: 10,
      diskonBulanan: 20,
      bufferJam: 2,
      bufferAntarJemput: 3,
      dendaTier: {
        mode: "PER_BLOK",
        blokMenit: 15,
        nominalPerBlok: 5000,
        hitungSetelahGrace: true,
        maksKaliHargaHarianPer24Jam: 1,
      },
      graceMenit: 15,
      depositNominal: 200000,
      jamBuka: "08:00",
      jamTutup: "20:00",
      biayaLuarJam: 25000,
      pendingTimeoutMenit: 120,
      maxDurasiHari: 30,
      refundH3Persen: 100,
      refundH1Persen: 50,
      refundNoShowPersen: 0,
      createdBy: "user_test",
      changeReason: "Seed test AVL-003",
    },
  });

  // Seed 11 Unit: u1..u11, semua Matic 125cc
  for (let i = 1; i <= 11; i++) {
    const u = await prisma.unit.create({
      data: {
        platNomor: `AB ${1000 + i} AVL`,
        tipe: "Matic 125cc",
        slug: `matic-avl-${i}`,
        status: i === 8 ? "MAINTENANCE" : "READY", // u8 = MAINTENANCE → tidak masuk hasil
      },
    });
    unitIds[`u${i}`] = u.id;
  }

  // Booking u3: 2027-01-15 11:00–13:00 + buffer 2h → s/d 15:00 → BENTROK dengan [10:00, 16:00)
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-AVL003-U3",
      unitId: unitIds.u3!,
      customerId,
      mulai: new Date("2027-01-15T11:00:00Z"),
      selesai: new Date("2027-01-15T13:00:00Z"),
      bufferSampai: new Date("2027-01-15T15:00:00Z"),
      status: "CONFIRMED",
      hargaDasar: 100000,
      diskon: 0,
      totalHarga: 100000,
      dpNominal: 30000,
      depositNominal: 0,
      policySnapshot: {},
      policyVersionId: "pol_dummy",
    },
  });

  // Booking u7: BEDA HARI (16 Jan) → tidak bentrok
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-AVL003-U7",
      unitId: unitIds.u7!,
      customerId,
      mulai: new Date("2027-01-16T10:00:00Z"),
      selesai: new Date("2027-01-16T14:00:00Z"),
      bufferSampai: new Date("2027-01-16T16:00:00Z"),
      status: "CONFIRMED",
      hargaDasar: 100000,
      diskon: 0,
      totalHarga: 100000,
      dpNominal: 30000,
      depositNominal: 0,
      policySnapshot: {},
      policyVersionId: "pol_dummy",
    },
  });

  // Booking u9: berakhir TEPAT di mulai target (10:00) → TIDAK bentrok (batas [) )
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-AVL003-U9",
      unitId: unitIds.u9!,
      customerId,
      mulai: new Date("2027-01-15T06:00:00Z"),
      selesai: new Date("2027-01-15T08:00:00Z"),
      bufferSampai: new Date("2027-01-15T10:00:00Z"), // = tepat mulai target
      status: "CONFIRMED",
      hargaDasar: 100000,
      diskon: 0,
      totalHarga: 100000,
      dpNominal: 30000,
      depositNominal: 0,
      policySnapshot: {},
      policyVersionId: "pol_dummy",
    },
  });

  // Booking u10: bufferSampai 1ms SETELAH mulai target → BENTROK
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-AVL003-U10",
      unitId: unitIds.u10!,
      customerId,
      mulai: new Date("2027-01-15T06:00:00Z"),
      selesai: new Date("2027-01-15T08:00:00Z"),
      bufferSampai: new Date("2027-01-15T10:00:00.001Z"), // 1ms setelah 10:00
      status: "CONFIRMED",
      hargaDasar: 100000,
      diskon: 0,
      totalHarga: 100000,
      dpNominal: 30000,
      depositNominal: 0,
      policySnapshot: {},
      policyVersionId: "pol_dummy",
    },
  });

  // Booking u11: 16:30-17:30 + buffer 2h → s/d 17:30.
  // - Buffer 2h target [10:00, 16:00) → aman (16:30 > 16:00).
  // - Buffer 3h target [10:00, 17:00) → BENTROK (16:30 < 17:00).
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-AVL003-U11",
      unitId: unitIds.u11!,
      customerId,
      mulai: new Date("2027-01-15T16:30:00Z"),
      selesai: new Date("2027-01-15T17:30:00Z"),
      bufferSampai: new Date("2027-01-15T17:30:00Z"),
      status: "CONFIRMED",
      hargaDasar: 100000,
      diskon: 0,
      totalHarga: 100000,
      dpNominal: 30000,
      depositNominal: 0,
      policySnapshot: {},
      policyVersionId: "pol_dummy",
    },
  });

  // Blackout u5: 09:00–12:00 → bentrok dengan [10:00, 16:00)
  await prisma.blackout.create({
    data: {
      unitId: unitIds.u5!,
      mulai: new Date("2027-01-15T09:00:00Z"),
      selesai: new Date("2027-01-15T12:00:00Z"),
      alasan: "Servis singkat",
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

describe("AVL-003: listAvailableUnits", () => {
  const mulai = new Date("2027-01-15T10:00:00Z");
  const selesai = new Date("2027-01-15T14:00:00Z");

  it("11 unit + buffer sama → 7 unit tersedia, jumlah query kecil (≤ 5)", async () => {
    const spyUnit = vi.spyOn(prisma.unit, "findMany");
    const spyPolicy = vi.spyOn(prisma.policy, "findMany");
    const spyRaw = vi.spyOn(prisma, "$queryRaw");

    const result = await listAvailableUnits({ mulai, selesai });

    // u1, u2, u4, u6, u7 (beda hari), u9 (batas [) pas), u11 (16:30 > 16:00) → 7 unit
    const expectedAvailable = ["u1", "u2", "u4", "u6", "u7", "u9", "u11"].map((k) => unitIds[k]!);
    const resultIds = result.map((r) => r.unitId).sort();
    expect(resultIds).toEqual(expectedAvailable.sort());

    const totalQueries =
      spyUnit.mock.calls.length + spyPolicy.mock.calls.length + spyRaw.mock.calls.length;
    expect(totalQueries).toBeLessThanOrEqual(5);
    console.log(
      `[AVL-003] Total query: ${totalQueries} (unit:${spyUnit.mock.calls.length}, policy:${spyPolicy.mock.calls.length}, raw:${spyRaw.mock.calls.length})`
    );

    spyUnit.mockRestore();
    spyPolicy.mockRestore();
    spyRaw.mockRestore();
  });

  it("filter tipe 'Matic 125cc' tetap bekerja", async () => {
    const result = await listAvailableUnits({ mulai, selesai, tipe: "Matic 125cc" });
    // Semua unit kita bertipe Matic, jadi hasil sama (7)
    expect(result.length).toBe(7);
  });

  it("tipe tidak cocok → hasil kosong", async () => {
    const result = await listAvailableUnits({ mulai, selesai, tipe: "Sport 999cc" });
    expect(result).toEqual([]);
  });

  it("denganAntarJemput=true → buffer jadi 3h → u11 jadi bentrok", async () => {
    // bufferSampai baru = 14:00 + 3h = 17:00
    // u11 booking 16:30-17:30 -> [16:30, 17:30) vs [10:00, 17:00) -> BENTROK
    // Unit tersedia: u1,u2,u4,u6,u7,u9 = 6 unit
    const result = await listAvailableUnits({ mulai, selesai, denganAntarJemput: true });
    const ids = result.map((r) => r.unitId);
    expect(ids).not.toContain(unitIds.u11); // u11 bentrok karena buffer lebih panjang
    expect(ids).toContain(unitIds.u1); // u1 tetap aman
    expect(result.length).toBe(6);
  });
});
