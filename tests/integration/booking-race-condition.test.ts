import { randomUUID } from "node:crypto";
import { execSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { BookingStatus, Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

/**
 * Deteksi apakah Docker daemon tersedia.
 * Testcontainers membutuhkan Docker untuk start container PostgreSQL.
 * Kalau Docker tidak tersedia (mis. Windows tanpa Docker Desktop),
 * integration test akan di-skip, bukan fail.
 */
function isDockerAvailable(): boolean {
  try {
    execSync("docker info", { stdio: "ignore", timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

const HAS_DOCKER = isDockerAvailable();

describe.skipIf(!HAS_DOCKER)("Booking Race Condition Verification (DB-008)", () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;
  let prisma: PrismaClient;

  let testCustomerId: string;
  let testUnitId: string;
  let testPolicyVersionId: string;

  const validPolicySnapshot: Prisma.InputJsonObject = {
    id: "snapshot-race-1",
    version: 1,
    effectiveFrom: "2025-01-01T00:00:00.000Z",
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
  };

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16")
      .withDatabase("test_rental_motor_race")
      .withUsername("test_user")
      .withPassword("test_password")
      .start();

    const connectionUri = container.getConnectionUri();
    process.env.DATABASE_URL = connectionUri;

    execSync("pnpm prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: connectionUri },
      stdio: "pipe",
    });

    pool = new Pool({ connectionString: connectionUri, max: 25 });
    const adapter = new PrismaPg(pool);
    prisma = new PrismaClient({ adapter, log: ["warn", "error"] });

    const owner = await prisma.user.create({
      data: {
        email: `owner-race-${randomUUID().slice(0, 8)}@example.com`,
        nama: "Owner Race Test",
        passwordHash: "dummyhash123",
        role: "OWNER",
      },
    });

    const policy = await prisma.policy.create({
      data: {
        scope: "GLOBAL",
        scopeKey: null,
        version: 1,
        billingMode: "HYBRID",
        hargaPerJam: 10000,
        hargaHarian: 150000,
        minDurasiJam: 12,
        diskonMingguan: 10,
        diskonBulanan: 20,
        bufferJam: 2,
        bufferAntarJemput: 3,
        dendaTier: validPolicySnapshot.dendaTier as Prisma.InputJsonValue,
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
        createdBy: owner.id,
        changeReason: "Init Race Test Policy",
      },
    });
    testPolicyVersionId = policy.id;

    const customer = await prisma.customer.create({
      data: {
        nama: "Customer Race",
        noHp: `0812${Math.floor(10000000 + Math.random() * 89999999)}`,
        email: `race-${randomUUID().slice(0, 8)}@example.com`,
      },
    });
    testCustomerId = customer.id;

    const unit = await prisma.unit.create({
      data: {
        platNomor: `AB ${Math.floor(1000 + Math.random() * 8999)} RC`,
        tipe: "Matic 125cc",
        slug: `matic-race-${randomUUID().slice(0, 8)}`,
        status: "READY",
      },
    });
    testUnitId = unit.id;
  }, 120000);

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
    if (pool) {
      await pool.end();
    }
    if (container) {
      await container.stop();
    }
  });

  it("memastikan hanya 1 dari 20 insert Booking paralel pada unit dan rentang waktu yang sama yang berhasil", async () => {
    const mulai = new Date("2026-12-10T08:00:00.000Z");
    const selesai = new Date("2026-12-10T12:00:00.000Z");
    const bufferSampai = new Date("2026-12-10T14:00:00.000Z");

    const attempts = Array.from({ length: 20 }, (_, idx) => {
      const kodeBooking = `RMJ-RACE-${String(idx + 1).padStart(2, "0")}-${randomUUID().slice(0, 6)}`;

      const payload: Prisma.BookingUncheckedCreateInput = {
        kodeBooking,
        unitId: testUnitId,
        customerId: testCustomerId,
        mulai,
        selesai,
        bufferSampai,
        policyVersionId: testPolicyVersionId,
        policySnapshot: validPolicySnapshot,
        hargaDasar: 150000,
        diskon: 0,
        totalHarga: 150000,
        status: BookingStatus.CONFIRMED,
      };

      return prisma.booking.create({ data: payload });
    });

    const results = await Promise.allSettled(attempts);

    const fulfilled = results.filter(
      (
        result
      ): result is PromiseFulfilledResult<Awaited<ReturnType<typeof prisma.booking.create>>> =>
        result.status === "fulfilled"
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(19);

    for (const item of rejected) {
      const errorStr = String(item.reason);
      const serialized = JSON.stringify(item.reason) ?? "";
      const combined = `${errorStr} ${serialized}`;

      const hasConstraintName = combined.includes("no_overlap_bookings");
      const hasSqlState = combined.includes("23P01");
      expect(hasConstraintName || hasSqlState).toBe(true);
    }

    const totalBookingsInDb = await prisma.booking.count({
      where: {
        unitId: testUnitId,
        mulai,
        bufferSampai,
      },
    });
    expect(totalBookingsInDb).toBe(1);
  });
});
