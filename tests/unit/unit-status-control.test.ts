import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { UnitStatusControl, mapUnitStatusError } from "@/components/admin/UnitStatusControl";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/server/actions/unit", () => ({
  setUnitStatus: vi.fn(),
}));

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open?: boolean; children: React.ReactNode }) =>
    open ? React.createElement("div", { "data-testid": "confirm-dialog" }, children) : null,
  DialogContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogHeader: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogTitle: ({ children }: { children: React.ReactNode }) =>
    React.createElement("h2", null, children),
  DialogDescription: ({ children }: { children: React.ReactNode }) =>
    React.createElement("p", null, children),
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DropdownMenuItem: ({ children, disabled }: { children: React.ReactNode; disabled?: boolean }) =>
    React.createElement("button", { type: "button", disabled }, children),
}));

describe("UnitStatusControl & Error Mapping (FLEET-004)", () => {
  describe("mapUnitStatusError", () => {
    it("memetakan semua kode error setUnitStatus ke pesan yang jelas", () => {
      expect(mapUnitStatusError("STATUS_OTOMATIS")).toContain("Status RENTED");
      expect(mapUnitStatusError("ADA_BOOKING_AKTIF", ["RMJ-100001"])).toContain("RMJ-100001");
      expect(mapUnitStatusError("UNIT_TIDAK_DITEMUKAN")).toContain("tidak ditemukan");
      expect(mapUnitStatusError("FORBIDDEN")).toContain("tidak memiliki akses");
      expect(mapUnitStatusError("UNAUTHORIZED")).toContain("tidak memiliki akses");
      expect(mapUnitStatusError("INVALID_INPUT")).toContain("tidak valid");
    });
  });

  describe("UnitStatusControl rendering", () => {
    it("merender kontrol Ubah Status dengan opsi Set READY dan Set MAINTENANCE", () => {
      const html = renderToStaticMarkup(
        React.createElement(UnitStatusControl, {
          unitId: "unit-1",
          platNomor: "AB 1234 CD",
          currentStatus: "READY",
        })
      );

      expect(html).toContain("Ubah Status");
      expect(html).toContain("Set READY");
      expect(html).toContain("Set MAINTENANCE");
    });

    it("menonaktifkan tombol untuk status RENTED dengan label Otomatis (Rented)", () => {
      const html = renderToStaticMarkup(
        React.createElement(UnitStatusControl, {
          unitId: "unit-2",
          platNomor: "AB 5678 EF",
          currentStatus: "RENTED",
        })
      );

      expect(html).toContain("Otomatis (Rented)");
      expect(html).toContain("disabled");
    });

    it("menampilkan dialog konfirmasi beserta daftar kode booking mendatang saat ada ADA_BOOKING_MENDATANG", () => {
      const html = renderToStaticMarkup(
        React.createElement(UnitStatusControl, {
          unitId: "unit-1",
          platNomor: "AB 1234 CD",
          currentStatus: "READY",
          initialConfirm: {
            targetStatus: "MAINTENANCE",
            bookings: ["RMJ-200001", "RMJ-200002"],
          },
        })
      );

      expect(html).toContain("Konfirmasi Ubah Status ke MAINTENANCE");
      expect(html).toContain("RMJ-200001");
      expect(html).toContain("RMJ-200002");
      expect(html).toContain("Tetap Ubah ke MAINTENANCE");
    });
  });
});
