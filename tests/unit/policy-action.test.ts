import { describe, it, expect, vi, beforeEach } from "vitest";
import { upsertPolicy } from "@/server/actions/policy";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-guard";
import { Prisma } from "@prisma/client";

// 1. Mock semua dependensi eksternal
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/auth-guard", () => ({
  requireRole: vi.fn(),
  UnauthorizedError: class extends Error {},
  ForbiddenError: class extends Error {},
}));
vi.mock("@/lib/audit", () => ({
  writeAudit: vi.fn(),
}));
vi.mock("@/lib/db-errors", () => ({
  isUniqueViolation: vi.fn(() => false),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("Server Action - upsertPolicy (POL-003)", () => {
  const mockUser = { id: "owner-1", role: "OWNER", name: "Owner", email: "o@x.com" };
  const validInput = {
    scope: "GLOBAL",
    billingMode: "HYBRID",
    hargaPerJam: 10000,
    hargaHarian: 120000,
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
    changeReason: "Update tarif akhir tahun",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (requireRole as any).mockResolvedValue(mockUser);
  });

  it("harus membuat versi 1 jika belum ada policy sebelumnya", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (prisma.$transaction as any).mockImplementation(
      async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
        const tx = {
          policy: {
            findFirst: vi.fn().mockResolvedValue(null), // Belum ada policy
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            create: vi
              .fn()
              .mockImplementation((args: any) =>
                Promise.resolve({ id: "pol-1", version: 1, ...args.data })
              ),
          },
        } as unknown as Prisma.TransactionClient;
        return callback(tx);
      }
    );

    const result = await upsertPolicy(validInput);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.policy.version).toBe(1);
    }
  });

  it("harus membuat versi 2 jika versi 1 sudah ada (tidak menimpa versi lama)", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (prisma.$transaction as any).mockImplementation(
      async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
        const tx = {
          policy: {
            findFirst: vi.fn().mockResolvedValue({ version: 1 }), // Versi 1 sudah ada
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            create: vi
              .fn()
              .mockImplementation((args: any) =>
                Promise.resolve({ id: "pol-2", version: 2, ...args.data })
              ),
          },
        } as unknown as Prisma.TransactionClient;
        return callback(tx);
      }
    );

    const result = await upsertPolicy(validInput);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.policy.version).toBe(2);
    }
  });

  it("harus menolak (error) jika effectiveFrom di masa lalu", async () => {
    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1); // 1 tahun lalu

    const result = await upsertPolicy({ ...validInput, effectiveFrom: pastDate });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("tidak boleh di masa lalu");
    }
  });
});
