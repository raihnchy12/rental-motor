import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "child_process";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PrismaClient, BookingStatus, Prisma } from "@prisma/client";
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

describe.skipIf(!HAS_DOCKER)("Booking Exclusion Constraint Integration Tests (DB-006)", () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;
  let prisma: PrismaClient;

  // Shared IDs for testing
  let testCustomerId1: string;
  let testCustomerId2: string;
  let testUnitId1: string;
  let testUnitId2: string;
  let testPolicyVersionId: string;

  const validPolicySnapshot: Prisma.InputJsonObject = {
    id: "snapshot-test-1",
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
    // 1. Jalankan container postgres:16
    container = await new PostgreSqlContainer("postgres:16")
      .withDatabase("test_rental_motor")
      .withUsername("test_user")
      .withPassword("test_password")
      .start();

    const connectionUri = container.getConnectionUri();
    process.env.DATABASE_URL = connectionUri;

    // 2. Jalankan prisma migrate deploy
    execSync("pnpm prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: connectionUri },
      stdio: "pipe",
    });

    // 3. Buat PrismaClient dengan PrismaPg adapter
    pool = new Pool({ connectionString: connectionUri });
    const adapter = new PrismaPg(pool);
    prisma = new PrismaClient({ adapter, log: ["warn", "error"] });

    // 4. Siapkan Data Dasar (Customer, Unit, Policy)
    const owner = await prisma.user.create({
      data: {
        email: "owner-test@example.com",
        nama: "Owner Test",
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
        changeReason: "Init Test Policy",
      },
    });
    testPolicyVersionId = policy.id;

    const customer1 = await prisma.customer.create({
      data: {
        nama: "Customer A",
        noHp: "081234567890",
        email: "cust.a@example.com",
      },
    });
    testCustomerId1 = customer1.id;

    const customer2 = await prisma.customer.create({
      data: {
        nama: "Customer B",
        noHp: "089876543210",
        email: "cust.b@example.com",
      },
    });
    testCustomerId2 = customer2.id;

    const unit1 = await prisma.unit.create({
      data: {
        platNomor: "AB 1001 EX",
        tipe: "Matic 125cc",
        slug: "matic-1001-ex",
        status: "READY",
      },
    });
    testUnitId1 = unit1.id;

    const unit2 = await prisma.unit.create({
      data: {
        platNomor: "AB 2002 EX",
        tipe: "Sport 150cc",
        slug: "sport-2002-ex",
        status: "READY",
      },
    });
    testUnitId2 = unit2.id;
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

  type BookingPayloadOverrides = Partial<
    Omit<Prisma.BookingUncheckedCreateInput, "unit" | "customer">
  > & {
    kodeBooking: string;
    mulai: Date;
    selesai: Date;
    bufferSampai: Date;
  };

  // Factory helper untuk Booking
  const createBookingPayload = (
    overrides: BookingPayloadOverrides
  ): Prisma.BookingUncheckedCreateInput => {
    const {
      kodeBooking,
      mulai,
      selesai,
      bufferSampai,
      customerId,
      unitId,
      policyVersionId,
      policySnapshot,
      hargaDasar,
      diskon,
      totalHarga,
      status,
      ...rest
    } = overrides;

    return {
      kodeBooking,
      customerId: customerId ?? testCustomerId1,
      unitId: unitId ?? testUnitId1,
      mulai,
      selesai,
      bufferSampai,
      policyVersionId: policyVersionId ?? testPolicyVersionId,
      policySnapshot: policySnapshot ?? validPolicySnapshot,
      hargaDasar: hargaDasar ?? 150000,
      diskon: diskon ?? 0,
      totalHarga: totalHarga ?? 150000,
      status: status ?? BookingStatus.CONFIRMED,
      ...rest,
    };
  };

  it("Kasus 1: dua booking unit sama dengan rentang [mulai, bufferSampai) beririsan -> insert kedua ditolak (error 23P01/no_overlap_bookings)", async () => {
    // Booking 1: 10:00 s/d 14:00 (bufferSampai 16:00)
    const mulai1 = new Date("2026-12-01T10:00:00.000Z");
    const selesai1 = new Date("2026-12-01T14:00:00.000Z");
    const bufferSampai1 = new Date("2026-12-01T16:00:00.000Z");

    await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE01-A",
        unitId: testUnitId1,
        mulai: mulai1,
        selesai: selesai1,
        bufferSampai: bufferSampai1,
        status: "CONFIRMED",
      }),
    });

    // Booking 2: 15:00 s/d 18:00 (beririsan dengan bufferSampai booking 1 yaitu 16:00)
    const mulai2 = new Date("2026-12-01T15:00:00.000Z");
    const selesai2 = new Date("2026-12-01T18:00:00.000Z");
    const bufferSampai2 = new Date("2026-12-01T20:00:00.000Z");

    let thrownError: unknown;
    try {
      await prisma.booking.create({
        data: createBookingPayload({
          kodeBooking: "RMJ-CASE01-B",
          unitId: testUnitId1,
          mulai: mulai2,
          selesai: selesai2,
          bufferSampai: bufferSampai2,
          status: "PENDING",
        }),
      });
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeDefined();
    // Cetak bentuk error asli untuk US-3.4 / db-errors.ts
    console.log("=== BENTUK ERROR ASLI PRISMA PADA EXCLUSION VIOLATION ===");
    console.log("Error object:", thrownError);
    console.log("Error string:", String(thrownError));
    console.log("=========================================================");

    const errorStr = String(thrownError);
    const hasConstraintName = errorStr.includes("no_overlap_bookings");
    const hasSqlState = errorStr.includes("23P01");
    expect(hasConstraintName || hasSqlState).toBe(true);
  });

  it("Kasus 2: booking bersebelahan (mulai booking B = bufferSampai booking A tepat) -> diizinkan", async () => {
    // Booking A: 00:00 - 04:00 (bufferSampai 06:00)
    const mulaiA = new Date("2026-12-02T00:00:00.000Z");
    const selesaiA = new Date("2026-12-02T04:00:00.000Z");
    const bufferSampaiA = new Date("2026-12-02T06:00:00.000Z");

    const bookingA = await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE02-A",
        unitId: testUnitId1,
        mulai: mulaiA,
        selesai: selesaiA,
        bufferSampai: bufferSampaiA,
      }),
    });
    expect(bookingA).toBeDefined();

    // Booking B: mulai tepat di bufferSampai A (06:00 - 10:00)
    const mulaiB = new Date("2026-12-02T06:00:00.000Z");
    const selesaiB = new Date("2026-12-02T10:00:00.000Z");
    const bufferSampaiB = new Date("2026-12-02T12:00:00.000Z");

    const bookingB = await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE02-B",
        unitId: testUnitId1,
        mulai: mulaiB,
        selesai: selesaiB,
        bufferSampai: bufferSampaiB,
      }),
    });
    expect(bookingB).toBeDefined();
    expect(bookingB.kodeBooking).toBe("RMJ-CASE02-B");
  });

  it("Kasus 3: unit berbeda, rentang waktu sama persis -> diizinkan", async () => {
    const mulai = new Date("2026-12-03T08:00:00.000Z");
    const selesai = new Date("2026-12-03T16:00:00.000Z");
    const bufferSampai = new Date("2026-12-03T18:00:00.000Z");

    const b1 = await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE03-U1",
        unitId: testUnitId1,
        mulai,
        selesai,
        bufferSampai,
      }),
    });

    const b2 = await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE03-U2",
        unitId: testUnitId2, // Unit berbeda
        customerId: testCustomerId2,
        mulai,
        selesai,
        bufferSampai,
      }),
    });

    expect(b1).toBeDefined();
    expect(b2).toBeDefined();
  });

  it("Kasus 4: booking A berstatus CANCELLED/COMPLETED/NO_SHOW -> tidak memblokir booking baru", async () => {
    const mulai = new Date("2026-12-04T08:00:00.000Z");
    const selesai = new Date("2026-12-04T16:00:00.000Z");
    const bufferSampai = new Date("2026-12-04T18:00:00.000Z");

    // Booking awal yang dibatalkan
    await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE04-CANCELLED",
        unitId: testUnitId1,
        mulai,
        selesai,
        bufferSampai,
        status: "CANCELLED",
      }),
    });

    // Booking baru di slot waktu yang sama persis
    const bBaru = await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE04-ACTIVE",
        unitId: testUnitId1,
        mulai,
        selesai,
        bufferSampai,
        status: "ACTIVE",
      }),
    });

    expect(bBaru).toBeDefined();
    expect(bBaru.status).toBe("ACTIVE");
  });

  it("Kasus 5: mengubah status A dari CANCELLED kembali ke PENDING saat slot sudah terisi -> ditolak", async () => {
    const mulai = new Date("2026-12-05T08:00:00.000Z");
    const selesai = new Date("2026-12-05T16:00:00.000Z");
    const bufferSampai = new Date("2026-12-05T18:00:00.000Z");

    // 1. Buat booking berstatus CANCELLED
    const cancelledBooking = await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE05-ORIG",
        unitId: testUnitId1,
        mulai,
        selesai,
        bufferSampai,
        status: "CANCELLED",
      }),
    });

    // 2. Buat booking aktif yang mengisi slot tersebut
    await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE05-FILLER",
        unitId: testUnitId1,
        mulai,
        selesai,
        bufferSampai,
        status: "CONFIRMED",
      }),
    });

    // 3. Coba update status booking pertama kembali ke PENDING
    let thrownError: unknown;
    try {
      await prisma.booking.update({
        where: { id: cancelledBooking.id },
        data: { status: "PENDING" },
      });
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeDefined();
    const errorStr = String(thrownError);
    expect(errorStr.includes("no_overlap_bookings") || errorStr.includes("23P01")).toBe(true);
  });

  it("Kasus 6: UPDATE selesai/bufferSampai yang membuat tumpang tindih -> ditolak", async () => {
    // Booking 1: 08:00 - 12:00 (bufferSampai 14:00)
    const b1 = await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE06-B1",
        unitId: testUnitId1,
        mulai: new Date("2026-12-06T08:00:00.000Z"),
        selesai: new Date("2026-12-06T12:00:00.000Z"),
        bufferSampai: new Date("2026-12-06T14:00:00.000Z"),
        status: "CONFIRMED",
      }),
    });

    // Booking 2: 15:00 - 18:00 (bufferSampai 20:00)
    await prisma.booking.create({
      data: createBookingPayload({
        kodeBooking: "RMJ-CASE06-B2",
        unitId: testUnitId1,
        mulai: new Date("2026-12-06T15:00:00.000Z"),
        selesai: new Date("2026-12-06T18:00:00.000Z"),
        bufferSampai: new Date("2026-12-06T20:00:00.000Z"),
        status: "CONFIRMED",
      }),
    });

    // Update B1 diperpanjang sampai menembus B2 (misal bufferSampai menjadi 16:00)
    let thrownError: unknown;
    try {
      await prisma.booking.update({
        where: { id: b1.id },
        data: {
          selesai: new Date("2026-12-06T14:00:00.000Z"),
          bufferSampai: new Date("2026-12-06T16:00:00.000Z"),
        },
      });
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeDefined();
    const errorStr = String(thrownError);
    expect(errorStr.includes("no_overlap_bookings") || errorStr.includes("23P01")).toBe(true);
  });
});
