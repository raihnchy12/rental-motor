import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { execSync } from "child_process";
import { isExclusionViolation } from "@/lib/db-errors";

function isDockerAvailable(): boolean {
  try {
    execSync("docker info", { stdio: "ignore", timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}
const HAS_DOCKER = isDockerAvailable();

describe.skipIf(!HAS_DOCKER)("BKG-005: Exclusion Error Handling", () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;
  let prisma: PrismaClient;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16")
      .withDatabase("test_bkg005")
      .withUsername("test_user")
      .withPassword("test_password")
      .start();

    const connectionUri = container.getConnectionUri();
    process.env.DATABASE_URL = connectionUri;

    execSync("pnpm prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: connectionUri },
      stdio: "pipe",
    });

    pool = new Pool({ connectionString: connectionUri });
    const adapter = new PrismaPg(pool);
    prisma = new PrismaClient({ adapter, log: ["warn", "error"] });
  }, 60000);

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
    if (pool) await pool.end();
    if (container) await container.stop();
  });

  it("harus mengenali error EXCLUDE dari PostgreSQL dan mengubahnya jadi pesan ramah", async () => {
    // 1. Buat data dummy (User, Policy, Customer, Unit)
    const owner = await prisma.user.create({
      data: { email: "test@ex.com", nama: "Test", passwordHash: "x", role: "OWNER" },
    });
    const policy = await prisma.policy.create({
      data: {
        scope: "GLOBAL",
        scopeKey: null,
        version: 1,
        billingMode: "HYBRID",
        hargaPerJam: 10000,
        hargaHarian: 100000,
        dendaTier: {},
        createdBy: owner.id,
        changeReason: "Test",
      },
    });
    const cust = await prisma.customer.create({ data: { nama: "Cust", noHp: "0811111" } });
    const unit = await prisma.unit.create({
      data: { platNomor: "AB 1", tipe: "Matic", slug: "ab-1" },
    });

    // 2. Booking Pertama (Sukses)
    const baseData = {
      unitId: unit.id,
      customerId: cust.id,
      mulai: new Date("2026-12-10T08:00:00Z"),
      selesai: new Date("2026-12-11T08:00:00Z"),
      bufferSampai: new Date("2026-12-11T10:00:00Z"),
      policyVersionId: policy.id,
      policySnapshot: {},
      hargaDasar: 100000,
      totalHarga: 100000,
      status: "CONFIRMED" as const,
    };
    await prisma.booking.create({ data: { ...baseData, kodeBooking: "RMJ-TEST-1" } });

    // 3. Booking Kedua di Slot yang Sama (Harus Gagal)
    let caughtError: unknown;
    try {
      await prisma.booking.create({ data: { ...baseData, kodeBooking: "RMJ-TEST-2" } });
    } catch (err) {
      caughtError = err;
    }

    // 4. Pastikan error tertangkap dan fungsi isExclusionViolation mendeteksinya
    expect(caughtError).toBeDefined();
    expect(isExclusionViolation(caughtError)).toBe(true);
  });
});
