import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/auth-guard", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth-guard")>("@/lib/auth-guard");
  return {
    ...actual,
    requireRole: vi.fn(),
  };
});

const { mockTx } = vi.hoisted(() => ({
  mockTx: {
    unit: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/audit", () => ({
  writeAudit: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { upsertUnit } from "@/server/actions/unit";
import { requireRole, UnauthorizedError, ForbiddenError } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";
import { revalidatePath } from "next/cache";

const mockRequireRole = requireRole as unknown as Mock;
const mockTransaction = prisma.$transaction as unknown as Mock;
const mockWriteAudit = writeAudit as unknown as Mock;
const mockRevalidatePath = revalidatePath as unknown as Mock;

describe("upsertUnit Server Action (FLEET-003)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireRole.mockResolvedValue({
      id: "owner-1",
      email: "owner@rental.test",
      name: "Owner",
      role: "OWNER",
    });
    mockTransaction.mockImplementation(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
      cb(mockTx)
    );
  });

  it("memanggil requireRole('OWNER') di awal dan menolak UnauthorizedError / ForbiddenError", async () => {
    mockRequireRole.mockRejectedValueOnce(new UnauthorizedError());
    const unauth = await upsertUnit({ platNomor: "AB 1234 CD", tipe: "Vario 160" });
    expect(unauth).toEqual({ ok: false, error: "UNAUTHORIZED" });
    expect(mockRequireRole).toHaveBeenCalledWith("OWNER");
    expect(mockTransaction).not.toHaveBeenCalled();

    mockRequireRole.mockRejectedValueOnce(new ForbiddenError());
    const forbidden = await upsertUnit({ platNomor: "AB 1234 CD", tipe: "Vario 160" });
    expect(forbidden).toEqual({ ok: false, error: "FORBIDDEN" });
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("mengembalikan INVALID_INPUT jika input gagal validasi unitSchema", async () => {
    const res = await upsertUnit({ platNomor: "INVALID", tipe: "A" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe("INVALID_INPUT");
    }
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("membuat unit baru dengan status READY, slug otomatis via slugify, AuditLog, dan revalidatePath", async () => {
    const createdUnit = {
      id: "unit-1",
      platNomor: "AB 1234 CD",
      tipe: "Honda Vario 160",
      slug: "honda-vario-160-ab-1234-cd",
      status: "READY",
      deletedAt: null,
    };
    mockTx.unit.create.mockResolvedValue(createdUnit);

    const res = await upsertUnit({
      platNomor: "  ab 1234 cd ",
      tipe: "  Honda Vario 160 ",
      slug: "",
    });

    expect(res).toEqual({ ok: true, unit: createdUnit });
    expect(mockTx.unit.create).toHaveBeenCalledWith({
      data: {
        platNomor: "AB 1234 CD",
        tipe: "Honda Vario 160",
        slug: "honda-vario-160-ab-1234-cd",
        status: "READY",
      },
    });
    expect(mockWriteAudit).toHaveBeenCalledWith(mockTx, {
      actorType: "USER",
      actorId: "owner-1",
      action: "unit.create",
      entityId: "unit-1",
      before: null,
      after: createdUnit,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/armada");
  });

  it("memperbarui unit yang ada saat id disertakan dan menulis AuditLog unit.update", async () => {
    const existingUnit = {
      id: "unit-1",
      platNomor: "AB 1234 CD",
      tipe: "Honda Vario 150",
      slug: "honda-vario-150-ab-1234-cd",
      status: "READY",
      deletedAt: null,
    };
    const updatedUnit = {
      ...existingUnit,
      tipe: "Honda Vario 160",
      slug: "honda-vario-160-ab-1234-cd",
    };

    mockTx.unit.findUnique.mockResolvedValue(existingUnit);
    mockTx.unit.update.mockResolvedValue(updatedUnit);

    const res = await upsertUnit({
      id: "unit-1",
      platNomor: "AB 1234 CD",
      tipe: "Honda Vario 160",
      slug: "",
    });

    expect(res).toEqual({ ok: true, unit: updatedUnit });
    expect(mockTx.unit.update).toHaveBeenCalledWith({
      where: { id: "unit-1" },
      data: {
        platNomor: "AB 1234 CD",
        tipe: "Honda Vario 160",
        slug: "honda-vario-160-ab-1234-cd",
      },
    });
    expect(mockWriteAudit).toHaveBeenCalledWith(mockTx, {
      actorType: "USER",
      actorId: "owner-1",
      action: "unit.update",
      entityId: "unit-1",
      before: existingUnit,
      after: updatedUnit,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/armada");
  });

  it("mengembalikan UNIT_TIDAK_DITEMUKAN jika unit tidak ada atau sudah di-soft-delete", async () => {
    mockTx.unit.findUnique.mockResolvedValueOnce(null);
    const missing = await upsertUnit({
      id: "unit-missing",
      platNomor: "AB 1234 CD",
      tipe: "Vario 160",
    });
    expect(missing).toEqual({ ok: false, error: "UNIT_TIDAK_DITEMUKAN" });

    mockTx.unit.findUnique.mockResolvedValueOnce({
      id: "unit-deleted",
      platNomor: "AB 1234 CD",
      tipe: "Vario 160",
      slug: "vario-160-ab-1234-cd",
      deletedAt: new Date(),
    });
    const deleted = await upsertUnit({
      id: "unit-deleted",
      platNomor: "AB 1234 CD",
      tipe: "Vario 160",
    });
    expect(deleted).toEqual({ ok: false, error: "UNIT_TIDAK_DITEMUKAN" });
  });

  it("menangkap Prisma P2002 pada platNomor dan mengembalikan PLAT_SUDAH_ADA", async () => {
    const p2002Plat = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
      code: "P2002",
      clientVersion: "7.10.1",
      meta: { target: ["platNomor"] },
    });
    mockTransaction.mockRejectedValueOnce(p2002Plat);

    const res = await upsertUnit({
      platNomor: "AB 1234 CD",
      tipe: "Vario 160",
    });

    expect(res).toEqual({ ok: false, error: "PLAT_SUDAH_ADA" });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("menangkap Prisma P2002 pada slug dan mengembalikan SLUG_SUDAH_ADA", async () => {
    const p2002Slug = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
      code: "P2002",
      clientVersion: "7.10.1",
      meta: { target: ["slug"] },
    });
    mockTransaction.mockRejectedValueOnce(p2002Slug);

    const res = await upsertUnit({
      platNomor: "AB 1234 CD",
      tipe: "Vario 160",
      slug: "vario-160-ab-1234-cd",
    });

    expect(res).toEqual({ ok: false, error: "SLUG_SUDAH_ADA" });
  });

  it("memberikan fallback DATA_SUDAH_ADA saat P2002 tidak menyebutkan field platNomor/slug", async () => {
    const p2002UnknownField = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
      code: "P2002",
      clientVersion: "7.10.1",
      meta: { target: ["unknown_constraint"] },
    });
    mockTransaction.mockRejectedValueOnce(p2002UnknownField);

    const res = await upsertUnit({
      platNomor: "AB 1234 CD",
      tipe: "Vario 160",
    });

    expect(res).toEqual({ ok: false, error: "DATA_SUDAH_ADA" });
  });

  it("melempar ulang error tak dikenal agar tertangkap error monitoring", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockTransaction.mockRejectedValueOnce(new Error("DB_CONNECTION_LOST"));

    await expect(
      upsertUnit({
        platNomor: "AB 1234 CD",
        tipe: "Vario 160",
      })
    ).rejects.toThrow("DB_CONNECTION_LOST");

    consoleSpy.mockRestore();
  });
});
