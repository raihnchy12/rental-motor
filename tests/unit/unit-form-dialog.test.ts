import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { zodResolver } from "@hookform/resolvers/zod";
import { unitSchema } from "@/lib/zod-schemas";
import { UnitFormDialog, mapUpsertUnitError } from "@/components/admin/UnitFormDialog";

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
  upsertUnit: vi.fn(),
}));

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "dialog" }, children),
  DialogTrigger: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "dialog-trigger" }, children),
  DialogContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "dialog-content" }, children),
  DialogHeader: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogTitle: ({ children }: { children: React.ReactNode }) =>
    React.createElement("h2", null, children),
  DialogDescription: ({ children }: { children: React.ReactNode }) =>
    React.createElement("p", null, children),
}));

describe("UnitFormDialog & Server Error Mapping (FLEET-002)", () => {
  describe("mapUpsertUnitError", () => {
    it("memetakan error duplikat plat & slug ke field masing-masing", () => {
      expect(mapUpsertUnitError("PLAT_SUDAH_ADA")).toEqual({
        field: "platNomor",
        message: "Plat nomor sudah terdaftar di sistem.",
      });
      expect(mapUpsertUnitError("SLUG_SUDAH_ADA")).toEqual({
        field: "slug",
        message: "Slug sudah digunakan, silakan ubah Tipe atau Plat.",
      });
    });

    it("menangani UNIT_TIDAK_DITEMUKAN, DATA_SUDAH_ADA, dan akses ditolak secara eksplisit", () => {
      expect(mapUpsertUnitError("UNIT_TIDAK_DITEMUKAN")).toEqual({
        message: "Unit motor tidak ditemukan atau sudah dihapus.",
      });
      expect(mapUpsertUnitError("DATA_SUDAH_ADA")).toEqual({
        message: "Plat nomor atau slug sudah terdaftar di sistem.",
      });
      expect(mapUpsertUnitError("FORBIDDEN").message).toContain("tidak memiliki akses");
      expect(mapUpsertUnitError("UNAUTHORIZED").message).toContain("tidak memiliki akses");
      expect(mapUpsertUnitError("INVALID_INPUT").message).toContain("tidak valid");
    });
  });

  describe("zodResolver(unitSchema)", () => {
    it("menghasilkan error per field saat plat salah format dan tipe kosong", async () => {
      const resolver = zodResolver(unitSchema);
      const result = await resolver({ platNomor: "123", tipe: "   ", slug: "INVALID" }, undefined, {
        fields: {},
        shouldUseNativeValidation: false,
      });

      expect(result.errors.platNomor?.message).toContain("Format plat tidak valid");
      expect(result.errors.tipe?.message).toBe("Tipe motor minimal 2 karakter");
      expect(result.errors.slug?.message).toBe(
        "Slug hanya boleh huruf kecil, angka, dan strip (-)"
      );
    });
  });

  describe("UnitFormDialog rendering", () => {
    it("merender mode create dengan trigger, judul, dan field form yang benar", () => {
      const html = renderToStaticMarkup(
        React.createElement(UnitFormDialog, { mode: "create", defaultOpen: true })
      );

      expect(html).toContain("+ Tambah Unit");
      expect(html).toContain("Tambah Unit Motor");
      expect(html).toContain('id="platNomor"');
      expect(html).toContain('id="tipe"');
      expect(html).toContain('id="slug"');
    });

    it("merender mode edit dengan trigger Edit, judul Edit, dan field form lengkap", () => {
      const html = renderToStaticMarkup(
        React.createElement(UnitFormDialog, {
          mode: "edit",
          defaultOpen: true,
          initialData: {
            id: "unit-1",
            platNomor: "AB 1234 CD",
            tipe: "Vario 160",
            slug: "vario-160-ab-1234-cd",
          },
        })
      );

      expect(html).toContain("Edit");
      expect(html).toContain("Edit Unit Motor");
      expect(html).toContain("Ubah detail informasi motor.");
      expect(html).toContain('name="platNomor"');
      expect(html).toContain('name="tipe"');
      expect(html).toContain('name="slug"');
    });
  });
});
