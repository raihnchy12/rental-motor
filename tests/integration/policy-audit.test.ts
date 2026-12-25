import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";

// ============================================================
// Mock @/auth (hindari load @/lib/env.ts yang throw saat
// AUTH_SECRET/AUTH_URL/CRON_SECRET/NEXT_PUBLIC_BASE_URL kosong)
// ============================================================
vi.mock("@/auth", () => ({
  auth: vi.fn().mockResolvedValue({
    user: {
      id: "user_test_1",
      role: "OWNER",
      email: "test@test.com",
      name: "Test Owner",
    },
  }),
  signIn: vi.fn(),
  signOut: vi.fn(),
  handlers: { GET: vi.fn(), POST: vi.fn() },
}));

// ============================================================
// Mock next/cache — revalidatePath() tidak bisa dipanggil di
// luar Next.js request context (akan throw "static generation
// store missing"). Di test, cukup no-op.
// ============================================================
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

let container: StartedPostgreSqlContainer;
let prisma: typeof import("@/lib/prisma").prisma;
let upsertPolicy: typeof import("@/server/actions/policy").upsertPolicy;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16").start();
  process.env.DATABASE_URL = container.getConnectionUri();

  execSync("pnpm prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
    stdio: "pipe",
  });

  const prismaModule = await import("@/lib/prisma");
  prisma = prismaModule.prisma;

  const actionModule = await import("@/server/actions/policy");
  upsertPolicy = actionModule.upsertPolicy;

  await prisma.user.create({
    data: {
      id: "user_test_1",
      email: "test@test.com",
      nama: "Test Owner",
      passwordHash: "$2a$12$dummyhashdummyhashdummyhashdummyhashdummy",
      role: "OWNER",
    },
  });
}, 60_000);

afterAll(async () => {
  // ============================================================
  // Tangkap 57P01 ("terminating connection due to administrator
  // command") dari pool pg saat container di-stop.
  //
  // Mengapa: prisma.$disconnect() meminta pool menutup koneksi,
  // tapi socket TCP belum benar-benar close saat container.stop()
  // mematikan Postgres. pg-protocol melempar 57P01 sebagai
  // uncaught exception — bukan via Promise — sehingga Vitest
  // menganggapnya error fatal (exit code 1) meskipun semua test
  // passed.
  // ============================================================
  function isPgTermination(err: unknown): boolean {
    return (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "57P01"
    );
  }

  const swallowUncaught = (err: unknown) => {
    if (isPgTermination(err)) return;
    throw err;
  };
  const swallowUnhandled = (reason: unknown) => {
    if (isPgTermination(reason)) return;
    throw reason;
  };

  process.on("uncaughtException", swallowUncaught);
  process.on("unhandledRejection", swallowUnhandled);

  try {
    await prisma?.$disconnect();
    // Beri waktu socket menutup dengan rapi sebelum container mati
    await new Promise((r) => setTimeout(r, 500));
    await container?.stop();
    // Biarkan event loop memproses sisa close event
    await new Promise((r) => setTimeout(r, 200));
  } finally {
    process.off("uncaughtException", swallowUncaught);
    process.off("unhandledRejection", swallowUnhandled);
  }
}, 30_000);

// ============================================================
// Helper: payload policy valid
// ============================================================
function makePayload(overrides: Record<string, unknown> = {}) {
  return {
    scope: "GLOBAL" as const,
    scopeKey: null,
    billingMode: "HYBRID" as const,
    hargaPerJam: 10000,
    hargaHarian: 150000,
    minDurasiJam: 12,
    hargaMinimum: null,
    diskonMingguan: 10,
    diskonBulanan: 20,
    bufferJam: 2,
    bufferAntarJemput: 3,
    dendaTier: {
      mode: "PER_BLOK" as const,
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
    changeReason: "Seed awal test",
    ...overrides,
  };
}

// ============================================================
// Tests
// ============================================================
describe("POL-007: Audit log policy.create_version", () => {
  it("menyimpan tepat 1 AuditLog untuk v1, with before=null", async () => {
    const result = await upsertPolicy(makePayload());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const audits = await prisma.auditLog.findMany({
      where: {
        action: "policy.create_version",
        entityId: result.policy.id,
      },
    });

    expect(audits).toHaveLength(1);
    expect(audits[0]!.before).toBeNull();

    const after = audits[0]!.after as Record<string, unknown>;
    expect(after.version).toBe(1);
    expect(after.hargaPerJam).toBe(10000);
    expect(after.changeReason).toBe("Seed awal test");
    expect(after).not.toHaveProperty("id");
    expect(after).not.toHaveProperty("createdAt");
    expect(typeof after.effectiveFrom).toBe("string");
  });

  it("menyimpan before berisi versi sebelumnya untuk v2", async () => {
    const result = await upsertPolicy(
      makePayload({
        hargaPerJam: 12000,
        changeReason: "Naikkan harga per jam dari 10rb ke 12rb",
      })
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const audits = await prisma.auditLog.findMany({
      where: {
        action: "policy.create_version",
        entityId: result.policy.id,
      },
    });

    expect(audits).toHaveLength(1);

    const before = audits[0]!.before as Record<string, unknown>;
    const after = audits[0]!.after as Record<string, unknown>;

    expect(before.version).toBe(1);
    expect(before.hargaPerJam).toBe(10000);

    expect(after.version).toBe(2);
    expect(after.hargaPerJam).toBe(12000);
    expect(after.changeReason).toBe("Naikkan harga per jam dari 10rb ke 12rb");
  });

  it("tidak menyimpan AuditLog saat validasi gagal", async () => {
    const before = await prisma.auditLog.count({
      where: { action: "policy.create_version" },
    });

    const result = await upsertPolicy(makePayload({ hargaPerJam: 0 }));
    expect(result.ok).toBe(false);

    const after = await prisma.auditLog.count({
      where: { action: "policy.create_version" },
    });
    expect(after).toBe(before);
  });

  it("audit & policy atomic: jumlah audit = jumlah policy", async () => {
    const totalPolicies = await prisma.policy.count();
    const totalAudits = await prisma.auditLog.count({
      where: { action: "policy.create_version" },
    });
    expect(totalAudits).toBe(totalPolicies);
  });
});
