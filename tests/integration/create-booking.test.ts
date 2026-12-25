import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";

// Mock next/cache — revalidatePath() tidak punya request context di Vitest
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

// Optional: aktifkan jika createBooking memanggil verifyTurnstile (BKG-009)
vi.mock("@/lib/turnstile", () => ({
  verifyTurnstile: vi.fn().mockResolvedValue(true),
}));

function isDockerAvailable(): boolean {
  try {
    execSync("docker info", { stdio: "ignore", timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}
const HAS_DOCKER = isDockerAvailable();

let container: StartedPostgreSqlContainer;
let prisma: typeof import("@/lib/prisma").prisma;
let createBooking: typeof import("@/server/actions/booking").createBooking;
let hitungHarga: typeof import("@/lib/pricing").hitungHarga;

let unitId: string;
let globalPolicyId: string;

function iso(hoursFromNow: number): string {
  return new Date(Date.now() + hoursFromNow * 3600 * 1000).toISOString();
}

describe.skipIf(!HAS_DOCKER)("BKG-008: createBooking Race Condition & Guards", () => {
  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    process.env.DATABASE_URL = container.getConnectionUri();

    execSync("pnpm prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
      stdio: "pipe",
    });

    prisma = (await import("@/lib/prisma")).prisma;
    createBooking = (await import("@/server/actions/booking")).createBooking;
    hitungHarga = (await import("@/lib/pricing")).hitungHarga;

    // Seed Owner (FK untuk policy.createdBy)
    const owner = await prisma.user.create({
      data: {
        email: "owner-bkg008@test.local",
        nama: "Owner BKG008",
        passwordHash: "$2a$12$dummyhashdummyhashdummyhashdummyhashdummy",
        role: "OWNER",
      },
    });

    // Seed Policy GLOBAL — jam operasional full day agar semua waktu valid
    const policy = await prisma.policy.create({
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
        jamBuka: "00:00",
        jamTutup: "23:59",
        biayaLuarJam: 0,
        pendingTimeoutMenit: 120,
        maxDurasiHari: 30,
        refundH3Persen: 100,
        refundH1Persen: 50,
        refundNoShowPersen: 0,
        createdBy: owner.id,
        changeReason: "Seed BKG-008",
      },
    });
    globalPolicyId = policy.id;

    const unit = await prisma.unit.create({
      data: {
        platNomor: "AB 8008 BKG",
        tipe: "Matic 125cc",
        slug: "matic-bkg008",
        status: "READY",
      },
    });
    unitId = unit.id;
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

  function baseInput(overrides: Record<string, unknown> = {}) {
    return {
      unitId,
      nama: "Budi Test",
      noHp: "081234567890",
      email: "budi@test.local",
      mulai: iso(48),
      selesai: iso(72),
      denganAntarJemput: false,
      ktpFileKey: "test/ktp.jpg",
      simFileKey: "test/sim.jpg",
      setujuSK: true as const,
      turnstileToken: "dummy-token",
      ...overrides,
    };
  }

  it("20 panggilan paralel ke slot identik → tepat 1 sukses, 19 SLOT_BENTROK", async () => {
    const slotStart = iso(120);
    const slotEnd = iso(144);

    const attempts = Array.from({ length: 20 }, (_, idx) =>
      createBooking(
        baseInput({
          noHp: `0812${String(10000000 + idx).padStart(8, "0")}`,
          nama: `Budi Test ${idx + 1}`,
          email: `budi${idx + 1}@test.local`,
          mulai: slotStart,
          selesai: slotEnd,
        })
      )
    );

    const results = await Promise.allSettled(attempts);

    // Semua harus resolve (tidak ada throw tak terduga)
    const rejected = results.filter((r) => r.status === "rejected");
    expect(rejected).toHaveLength(0);

    type FulfilledResult = PromiseFulfilledResult<Awaited<ReturnType<typeof createBooking>>>;
    const fulfilled = results.filter((r): r is FulfilledResult => r.status === "fulfilled");
    expect(fulfilled).toHaveLength(20);

    const successes = fulfilled.filter((r) => r.value.ok === true);
    const slotBentroks = fulfilled.filter(
      (r) => !r.value.ok && "error" in r.value && r.value.error === "SLOT_BENTROK"
    );

    if (successes.length !== 1 || slotBentroks.length !== 19) {
      console.log("=== Detail hasil 20 attempt ===");
      fulfilled.forEach((r, i) => {
        console.log(`Attempt ${i + 1}:`, r.value);
      });
    }

    expect(successes).toHaveLength(1);
    expect(slotBentroks).toHaveLength(19);

    // Verifikasi tepat 1 baris Booking pada slot ini
    const count = await prisma.booking.count({
      where: {
        unitId,
        mulai: new Date(slotStart),
      },
    });
    expect(count).toBe(1);
  }, 30_000);

  it("booking bersebelahan tepat di batas buffer → keduanya sukses", async () => {
    // Booking A: mulai +200h, selesai +224h (24 jam)
    // buffer policy = 2h → bufferSampai A = +226h
    const startA = iso(200);
    const endA = iso(224);
    const startB = iso(226); // tepat di bufferSampai A
    const endB = iso(250);

    const resultA = await createBooking(
      baseInput({
        noHp: "08111111001",
        nama: "Adjacent A",
        mulai: startA,
        selesai: endA,
      })
    );
    expect(resultA.ok).toBe(true);

    const resultB = await createBooking(
      baseInput({
        noHp: "08111111002",
        nama: "Adjacent B",
        mulai: startB,
        selesai: endB,
      })
    );
    expect(resultB.ok).toBe(true);
  });

  it("booking di rentang blackout → SLOT_BENTROK", async () => {
    await prisma.blackout.create({
      data: {
        unitId,
        mulai: new Date(iso(300)),
        selesai: new Date(iso(324)),
        alasan: "Servis BKG-008",
      },
    });

    const result = await createBooking(
      baseInput({
        noHp: "08111111003",
        nama: "Blackout Test",
        mulai: iso(310),
        selesai: iso(320),
      })
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("SLOT_BENTROK");
    }
  });

  it("pelanggan blacklist → TIDAK_DAPAT_DIPROSES", async () => {
    await prisma.customer.create({
      data: {
        noHp: "08111111004",
        nama: "Blacklisted Customer",
        isBlacklisted: true,
      },
    });

    const result = await createBooking(
      baseInput({
        noHp: "08111111004",
        nama: "Blacklisted Customer",
        mulai: iso(400),
        selesai: iso(424),
      })
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("TIDAK_DAPAT_DIPROSES");
    }
  });

  it("snapshot policy tersimpan dan total sesuai hitungHarga", async () => {
    const mulai = iso(500);
    const selesai = iso(548); // 48 jam = 2 hari

    const result = await createBooking(
      baseInput({
        noHp: "08111111005",
        nama: "Snapshot Test",
        mulai,
        selesai,
      })
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const booking = await prisma.booking.findUnique({
      where: { kodeBooking: result.kode },
    });

    expect(booking).not.toBeNull();
    if (!booking) return;

    const snapshot = booking.policySnapshot as Record<string, unknown>;
    expect(snapshot).toBeDefined();
    expect(snapshot.hargaPerJam).toBe(10000);
    expect(snapshot.hargaHarian).toBe(150000);
    expect(snapshot.version).toBe(1);

    const policy = await prisma.policy.findUnique({ where: { id: globalPolicyId } });
    expect(policy).not.toBeNull();
    if (!policy) return;

    const expected = hitungHarga(new Date(mulai), new Date(selesai), policy);
    expect(booking.totalHarga).toBe(expected.total);
    expect(booking.hargaDasar).toBe(expected.hargaDasar);
  });
});
