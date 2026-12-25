import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { auth } from "@/auth";
import {
  requireUser,
  requireRole,
  UnauthorizedError,
  ForbiddenError,
  type Role,
} from "@/lib/auth-guard";
import { deleteUnitAction } from "@/server/actions/example.actions";
import type { Session } from "next-auth";

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

const mockAuth = auth as unknown as Mock<() => Promise<Session | null>>;

describe("Auth Guard & Role Helper (AUTH-006 & AUTH-008)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const staffSession: Session = {
    user: {
      id: "user-staff-1",
      name: "Staff Rental",
      email: "staff@rental.test",
      role: "STAFF",
    },
    expires: "2026-12-31T23:59:59.999Z",
  };

  const ownerSession: Session = {
    user: {
      id: "user-owner-1",
      name: "Owner Rental",
      email: "owner@rental.test",
      role: "OWNER",
    },
    expires: "2026-12-31T23:59:59.999Z",
  };

  describe("requireUser", () => {
    it("harus melempar UnauthorizedError jika auth() mengembalikan null (tidak ada sesi)", async () => {
      mockAuth.mockResolvedValue(null);

      await expect(requireUser()).rejects.toThrow(UnauthorizedError);
      await expect(requireUser()).rejects.toThrow(
        "Unauthorized: Sesi tidak ditemukan atau kedaluwarsa"
      );
    });

    it("harus melempar UnauthorizedError jika auth() mengembalikan undefined", async () => {
      mockAuth.mockResolvedValue(undefined as unknown as null);

      await expect(requireUser()).rejects.toThrow(UnauthorizedError);
    });

    it("harus melempar UnauthorizedError jika sesi ada tapi user undefined/null", async () => {
      mockAuth.mockResolvedValue({
        expires: "2026-12-31T23:59:59.999Z",
      } as Session);

      await expect(requireUser()).rejects.toThrow(UnauthorizedError);
    });

    it("harus mengembalikan user yang valid jika sesi terautentikasi", async () => {
      mockAuth.mockResolvedValue(ownerSession);

      const user = await requireUser();
      expect(user).toBeDefined();
      expect(user.id).toBe("user-owner-1");
      expect(user.role).toBe("OWNER");
    });
  });

  describe("requireRole", () => {
    describe("Skenario Sesi Kosong / Tidak Terautentikasi", () => {
      it("harus menolak akses dan melempar UnauthorizedError jika auth() null", async () => {
        mockAuth.mockResolvedValue(null);

        await expect(requireRole("OWNER")).rejects.toThrow(UnauthorizedError);
        await expect(requireRole("STAFF")).rejects.toThrow(UnauthorizedError);
        await expect(requireRole("OWNER", "STAFF")).rejects.toThrow(UnauthorizedError);
      });

      it("harus menolak akses jika sesi tidak memiliki object user", async () => {
        mockAuth.mockResolvedValue({ expires: "2026-12-31T23:59:59.999Z" } as Session);

        await expect(requireRole("OWNER")).rejects.toThrow(UnauthorizedError);
      });
    });

    describe("Skenario Mengizinkan Akses Role yang Cocok", () => {
      it("harus mengizinkan akses saat role sesi OWNER meminta role OWNER", async () => {
        mockAuth.mockResolvedValue(ownerSession);

        const user = await requireRole("OWNER");
        expect(user).toBeDefined();
        expect(user.id).toBe("user-owner-1");
        expect(user.role).toBe("OWNER");
      });

      it("harus mengizinkan akses saat role sesi STAFF meminta role STAFF", async () => {
        mockAuth.mockResolvedValue(staffSession);

        const user = await requireRole("STAFF");
        expect(user).toBeDefined();
        expect(user.id).toBe("user-staff-1");
        expect(user.role).toBe("STAFF");
      });

      it("harus mengizinkan akses saat role sesi OWNER meminta daftar ['OWNER', 'STAFF']", async () => {
        mockAuth.mockResolvedValue(ownerSession);

        const user = await requireRole("OWNER", "STAFF");
        expect(user).toBeDefined();
        expect(user.role).toBe("OWNER");
      });

      it("harus mengizinkan akses saat role sesi STAFF meminta daftar ['OWNER', 'STAFF']", async () => {
        mockAuth.mockResolvedValue(staffSession);

        const user = await requireRole("OWNER", "STAFF");
        expect(user).toBeDefined();
        expect(user.role).toBe("STAFF");
      });
    });

    describe("Skenario Menolak Akses Role yang Tidak Cocok", () => {
      it("harus menolak akses dan melempar ForbiddenError saat role STAFF mencoba akses khusus OWNER", async () => {
        mockAuth.mockResolvedValue(staffSession);

        await expect(requireRole("OWNER")).rejects.toThrow(ForbiddenError);
        await expect(requireRole("OWNER")).rejects.toThrow(
          "Forbidden: Anda tidak memiliki akses ke sumber daya ini"
        );
      });

      it("harus menolak akses dan melempar ForbiddenError saat role OWNER mencoba akses khusus STAFF", async () => {
        mockAuth.mockResolvedValue(ownerSession);

        await expect(requireRole("STAFF")).rejects.toThrow(ForbiddenError);
      });

      it("harus menolak akses saat role sesi pengguna bukan OWNER maupun STAFF yang diizinkan", async () => {
        const unknownRoleSession = {
          user: {
            id: "user-guest-1",
            name: "Guest User",
            email: "guest@example.com",
            role: "GUEST" as unknown as Role,
          },
          expires: "2026-12-31T23:59:59.999Z",
        } as Session;

        mockAuth.mockResolvedValue(unknownRoleSession);

        await expect(requireRole("OWNER")).rejects.toThrow(ForbiddenError);
        await expect(requireRole("STAFF")).rejects.toThrow(ForbiddenError);
        await expect(requireRole("OWNER", "STAFF")).rejects.toThrow(ForbiddenError);
      });
    });
  });

  describe("deleteUnitAction (Contoh Server Action Proteksi Role)", () => {
    it("harus mengembalikan { ok: false, error: 'UNAUTHORIZED' } jika user belum login", async () => {
      mockAuth.mockResolvedValue(null);

      const result = await deleteUnitAction("unit-123");
      expect(result).toEqual({ ok: false, error: "UNAUTHORIZED" });
    });

    it("harus mengembalikan { ok: false, error: 'FORBIDDEN' } jika user ber-role STAFF", async () => {
      mockAuth.mockResolvedValue(staffSession);

      const result = await deleteUnitAction("unit-123");
      expect(result).toEqual({ ok: false, error: "FORBIDDEN" });
    });

    it("harus mengembalikan { ok: true } jika user ber-role OWNER", async () => {
      mockAuth.mockResolvedValue(ownerSession);

      const result = await deleteUnitAction("unit-123");
      expect(result).toEqual({ ok: true });
    });
  });
});
