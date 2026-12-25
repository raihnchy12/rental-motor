import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";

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
      update: vi.fn(),
    },
    booking: {
      findMany: vi.fn(),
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

import { setUnitStatus } from "@/server/actions/unit";
import { requireRole, UnauthorizedError, ForbiddenError } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";
import { revalidatePath } from "next/cache";

const mockRequireRole = requireRole as unknown as Mock;
const mockTransaction = prisma.$transaction as unknown as Mock;
const mockWriteAudit = writeAudit as unknown as Mock;
const mockRevalidatePath = revalidatePath as unknown as Mock;

describe("setUnitStatus Server Action (FLEET-004)", () => {
  const baseUnit = {
    id: "unit-1",
    platNomor: "AB 1234 CD",
    tipe: "Vario 160",
    slug: "vario-160-ab-1234-cd",
    status: "READY" as const,
    deletedAt: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireRole.mockResolvedValue({
      id: "staff-1",
      email: "staff@rental.test",
      name: "Staff",
      role: "STAFF",
    });
    mockTransaction.mockImplementation(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
      cb(mockTx)
    );
    mockTx.booking.findMany.mockResolvedValue([]);
  });

  describe("Otorisasi & Validasi Input", () => {
    it("mengizinkan OWNER dan STAFF serta menolak sesi tidak terautentikasi atau role terlarang", async () => {
      mockRequireRole.mockRejectedValueOnce(new UnauthorizedError());
      const unauth = await setUnitStatus("unit-1", "MAINTENANCE");
      expect(unauth).toEqual({ ok: false, error: "UNAUTHORIZED" });
      expect(mockRequireRole).toHaveBeenCalledWith("OWNER", "STAFF");
      expect(mockTransaction).not.toHaveBeenCalled();

      mockRequireRole.mockRejectedValueOnce(new ForbiddenError());
      const forbidden = await setUnitStatus("unit-1", "MAINTENANCE");
      expect(forbidden).toEqual({ ok: false, error: "FORBIDDEN" });
      expect(mockTransaction).not.toHaveBeenCalled();

      // Verifikasi role OWNER dan STAFF sama-sama dapat mengeksekusi
      for (const role of ["OWNER", "STAFF"] as const) {
        mockRequireRole.mockResolvedValueOnce({
          id: `${role.toLowerCase()}-1`,
          email: `${role.toLowerCase()}@rental.test`,
          name: role,
          role,
        });
        mockTx.unit.findUnique.mockResolvedValueOnce(baseUnit);
        mockTx.unit.update.mockResolvedValueOnce({ ...baseUnit, status: "MAINTENANCE" });

        const ok = await setUnitStatus("unit-1", "MAINTENANCE");
        expect(ok.ok).toBe(true);
      }
    });

    it("mengembalikan INVALID_INPUT bila unitId kosong atau status tidak valid", async () => {
      const badId = await setUnitStatus("   ", "MAINTENANCE");
      expect(badId.ok).toBe(false);
      if (!badId.ok) expect(badId.error).toBe("INVALID_INPUT");

      const badStatus = await setUnitStatus("unit-1", "INVALID" as never);
      expect(badStatus.ok).toBe(false);
      if (!badStatus.ok) expect(badStatus.error).toBe("INVALID_INPUT");

      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("mengembalikan UNIT_TIDAK_DITEMUKAN jika unit tidak ada atau sudah di-soft-delete", async () => {
      mockTx.unit.findUnique.mockResolvedValueOnce(null);
      const missing = await setUnitStatus("unit-missing", "MAINTENANCE");
      expect(missing).toEqual({ ok: false, error: "UNIT_TIDAK_DITEMUKAN" });

      mockTx.unit.findUnique.mockResolvedValueOnce({
        ...baseUnit,
        deletedAt: new Date(),
      });
      const deleted = await setUnitStatus("unit-1", "MAINTENANCE");
      expect(deleted).toEqual({ ok: false, error: "UNIT_TIDAK_DITEMUKAN" });
    });
  });

  describe("Aturan Transisi Manual READY <-> MAINTENANCE & Larangan RENTED", () => {
    it("berhasil mengubah READY -> MAINTENANCE dan MAINTENANCE -> READY serta mencatat AuditLog unit.status", async () => {
      const maintenanceUnit = { ...baseUnit, status: "MAINTENANCE" as const };
      mockTx.unit.findUnique.mockResolvedValueOnce(baseUnit);
      mockTx.unit.update.mockResolvedValueOnce(maintenanceUnit);

      const toMaint = await setUnitStatus("unit-1", "MAINTENANCE");
      expect(toMaint).toEqual({ ok: true, unit: maintenanceUnit });
      expect(mockTx.unit.update).toHaveBeenCalledWith({
        where: { id: "unit-1" },
        data: { status: "MAINTENANCE" },
      });
      expect(mockWriteAudit).toHaveBeenCalledWith(mockTx, {
        actorType: "USER",
        actorId: "staff-1",
        action: "unit.status",
        entityId: "unit-1",
        before: {
          id: "unit-1",
          platNomor: "AB 1234 CD",
          tipe: "Vario 160",
          status: "READY",
        },
        after: {
          id: "unit-1",
          platNomor: "AB 1234 CD",
          tipe: "Vario 160",
          status: "MAINTENANCE",
        },
      });
      expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/armada");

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
      mockTx.unit.findUnique.mockResolvedValueOnce(maintenanceUnit);
      mockTx.unit.update.mockResolvedValueOnce(baseUnit);

      const toReady = await setUnitStatus("unit-1", "READY");
      expect(toReady).toEqual({ ok: true, unit: baseUnit });
      expect(mockWriteAudit).toHaveBeenCalledWith(mockTx, {
        actorType: "USER",
        actorId: "owner-1",
        action: "unit.status",
        entityId: "unit-1",
        before: {
          id: "unit-1",
          platNomor: "AB 1234 CD",
          tipe: "Vario 160",
          status: "MAINTENANCE",
        },
        after: {
          id: "unit-1",
          platNomor: "AB 1234 CD",
          tipe: "Vario 160",
          status: "READY",
        },
      });
      expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/armada");
    });

    it("menolak perubahan manual ke atau dari RENTED dengan error STATUS_OTOMATIS", async () => {
      // Dari READY -> RENTED
      mockTx.unit.findUnique.mockResolvedValueOnce(baseUnit);
      expect(await setUnitStatus("unit-1", "RENTED")).toEqual({
        ok: false,
        error: "STATUS_OTOMATIS",
      });

      // Dari MAINTENANCE -> RENTED
      mockTx.unit.findUnique.mockResolvedValueOnce({ ...baseUnit, status: "MAINTENANCE" });
      expect(await setUnitStatus("unit-1", "RENTED")).toEqual({
        ok: false,
        error: "STATUS_OTOMATIS",
      });

      // Dari RENTED -> READY
      mockTx.unit.findUnique.mockResolvedValueOnce({ ...baseUnit, status: "RENTED" });
      expect(await setUnitStatus("unit-1", "READY")).toEqual({
        ok: false,
        error: "STATUS_OTOMATIS",
      });

      // Dari RENTED -> MAINTENANCE
      mockTx.unit.findUnique.mockResolvedValueOnce({ ...baseUnit, status: "RENTED" });
      expect(await setUnitStatus("unit-1", "MAINTENANCE")).toEqual({
        ok: false,
        error: "STATUS_OTOMATIS",
      });

      // Dari RENTED -> RENTED
      mockTx.unit.findUnique.mockResolvedValueOnce({ ...baseUnit, status: "RENTED" });
      expect(await setUnitStatus("unit-1", "RENTED")).toEqual({
        ok: false,
        error: "STATUS_OTOMATIS",
      });

      expect(mockTx.unit.update).not.toHaveBeenCalled();
      expect(mockWriteAudit).not.toHaveBeenCalled();
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("Pengecekan Booking Saat Mengubah ke MAINTENANCE", () => {
    it("menolak transisi ke MAINTENANCE jika ada booking ACTIVE atau LATE (termasuk saat force: true)", async () => {
      mockTx.unit.findUnique.mockResolvedValue(baseUnit);
      mockTx.booking.findMany.mockResolvedValueOnce([{ kodeBooking: "RMJ-100001" }]);

      const blocked = await setUnitStatus("unit-1", "MAINTENANCE");
      expect(blocked).toEqual({
        ok: false,
        error: "ADA_BOOKING_AKTIF",
        bookings: ["RMJ-100001"],
      });

      mockTx.booking.findMany.mockResolvedValueOnce([{ kodeBooking: "RMJ-100001" }]);
      const blockedEvenForced = await setUnitStatus("unit-1", "MAINTENANCE", { force: true });
      expect(blockedEvenForced).toEqual({
        ok: false,
        error: "ADA_BOOKING_AKTIF",
        bookings: ["RMJ-100001"],
      });

      expect(mockTx.unit.update).not.toHaveBeenCalled();
      expect(mockWriteAudit).not.toHaveBeenCalled();
    });

    it("mengembalikan ADA_BOOKING_MENDATANG dengan daftar kode booking dan berhasil jika force: true", async () => {
      mockTx.unit.findUnique.mockResolvedValue(baseUnit);
      // Panggilan 1: ACTIVE/LATE -> kosong; Panggilan 2: CONFIRMED/PENDING mendatang -> ada 2 booking
      mockTx.booking.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ kodeBooking: "RMJ-200001" }, { kodeBooking: "RMJ-200002" }]);

      const needConfirm = await setUnitStatus("unit-1", "MAINTENANCE");
      expect(needConfirm).toEqual({
        ok: false,
        error: "ADA_BOOKING_MENDATANG",
        bookings: ["RMJ-200001", "RMJ-200002"],
      });
      expect(mockTx.unit.update).not.toHaveBeenCalled();
      expect(mockWriteAudit).not.toHaveBeenCalled();

      // Sekarang ulangi dengan force: true -> ACTIVE/LATE kosong -> berhasil update + audit
      const maintenanceUnit = { ...baseUnit, status: "MAINTENANCE" as const };
      mockTx.booking.findMany.mockResolvedValueOnce([]);
      mockTx.unit.update.mockResolvedValueOnce(maintenanceUnit);

      const forced = await setUnitStatus("unit-1", "MAINTENANCE", { force: true });
      expect(forced).toEqual({ ok: true, unit: maintenanceUnit });
      expect(mockTx.unit.update).toHaveBeenCalledWith({
        where: { id: "unit-1" },
        data: { status: "MAINTENANCE" },
      });
      expect(mockWriteAudit).toHaveBeenCalledTimes(1);
      expect(mockWriteAudit).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({
          action: "unit.status",
          entityId: "unit-1",
        })
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/armada");
    });
  });
});
