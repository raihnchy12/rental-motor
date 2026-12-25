import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";

// Mock next/cache — revalidatePath() tidak punya request context di Vitest
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

// Catatan: Sengaja TIDAK me-mock @/lib/turnstile agar alur createBooking -> verifyTurnstile
// teruji end-to-end dengan spy pada global.fetch.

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

let unitId: string;

function iso(hoursFromNow: number): string {
  return new Date(Date.now() + hoursFromNow * 3600 * 1000).toISOString();
}

describe.skipIf(!HAS_DOCKER)("BKG-009: createBooking Turnstile Integration", () => {
  const originalEnv = process.env.TURNSTILE_SECRET_KEY;
  const originalFetch = global.fetch;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    process.env.DATABASE_URL = container.getConnectionUri();

    execSync("pnpm prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
      stdio: "pipe",
    });

    prisma = (await import("@/lib/prisma")).prisma;
    createBooking = (await import("@/server/actions/booking")).createBooking;

    const owner = await prisma.user.create({
      data: {
        email: "owner-turnstile@test.local",
        nama: "Owner Turnstile Test",
        passwordHash: "$2a$12$dummyhashdummyhashdummyhashdummyhashdummy",
        role: "OWNER",
      },
    });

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
        jamBuka: "00:00",
        jamTutup: "23:59",
        biayaLuarJam: 0,
        pendingTimeoutMenit: 120,
        maxDurasiHari: 30,
        refundH3Persen: 100,
        refundH1Persen: 50,
        refundNoShowPersen: 0,
        createdBy: owner.id,
        changeReason: "Seed BKG-009 Turnstile Test",
      },
    });

    const unit = await prisma.unit.create({
      data: {
        platNomor: "AB 9009 TRN",
        tipe: "Matic 125cc",
        slug: "matic-bkg009",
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

  beforeEach(() => {
    process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA";
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.TURNSTILE_SECRET_KEY;
    } else {
      process.env.TURNSTILE_SECRET_KEY = originalEnv;
    }
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  function baseInput(overrides: Record<string, unknown> = {}) {
    return {
      unitId,
      nama: "Budi Turnstile",
      noHp: "081299990001",
      email: "budi.turnstile@test.local",
      mulai: iso(48),
      selesai: iso(72),
      denganAntarJemput: false,
      ktpFileKey: "test/ktp.jpg",
      simFileKey: "test/sim.jpg",
      setujuSK: true as const,
      turnstileToken: "valid-turnstile-token",
      ...overrides,
    };
  }

  it("Test 1: createBooking dengan token valid -> ok: true, booking tersimpan", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    }) as unknown as typeof fetch;

    const res = await createBooking(
      baseInput({
        noHp: "081299990001",
        mulai: iso(48),
        selesai: iso(72),
      })
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      const saved = await prisma.booking.findUnique({
        where: { kodeBooking: res.kode },
      });
      expect(saved).not.toBeNull();
      expect(saved?.status).toBe("PENDING");
    }
  });

  it("Test 2: createBooking dengan token kosong (whitespace) -> ok: false, error: CAPTCHA_GAGAL", async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    // String kosong "" ditolak di langkah Zod (INVALID_INPUT);
    // whitespace "   " lolos Zod min(1) lalu ditolak verifyTurnstile -> CAPTCHA_GAGAL
    const resEmpty = await createBooking(baseInput({ turnstileToken: "" }));
    expect(resEmpty.ok).toBe(false);
    if (!resEmpty.ok) {
      expect(resEmpty.error).toBe("INVALID_INPUT");
    }

    const resWhitespace = await createBooking(baseInput({ turnstileToken: "   " }));
    expect(resWhitespace.ok).toBe(false);
    if (!resWhitespace.ok) {
      expect(resWhitespace.error).toBe("CAPTCHA_GAGAL");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("Test 3: createBooking dengan token invalid (Cloudflare success: false) -> ok: false, error: CAPTCHA_GAGAL", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        "error-codes": ["invalid-input-response"],
      }),
    }) as unknown as typeof fetch;

    const res = await createBooking(
      baseInput({
        noHp: "081299990003",
        mulai: iso(96),
        selesai: iso(120),
        turnstileToken: "invalid-token",
      })
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe("CAPTCHA_GAGAL");
    }
  });

  it("Test 4: verifikasi bahwa Cloudflare siteverify API benar-benar dipanggil", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    await createBooking(
      baseInput({
        noHp: "081299990004",
        mulai: iso(144),
        selesai: iso(168),
        turnstileToken: "spy-token-123",
      })
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      expect.objectContaining({
        method: "POST",
      })
    );
  });

  it("Test 5: test key Cloudflare (1x0000000000000000000000000000000AA) diterima di environment test", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    const res = await createBooking(
      baseInput({
        noHp: "081299990005",
        mulai: iso(192),
        selesai: iso(216),
        turnstileToken: "XXXX.DUMMY.TOKEN.XXXX",
      })
    );

    expect(res.ok).toBe(true);
    const bodyArg = fetchSpy.mock.calls[0]?.[1]?.body as URLSearchParams;
    expect(bodyArg.get("secret")).toBe("1x0000000000000000000000000000000AA");
    expect(bodyArg.get("response")).toBe("XXXX.DUMMY.TOKEN.XXXX");
  });
});
