import { describe, it, expect } from "vitest";
import { slugify } from "@/lib/utils";
import { unitSchema, resolveUnitSlug } from "@/lib/zod-schemas";

describe("slugify & unitSchema (FLEET-002)", () => {
  describe("slugify", () => {
    it("menormalkan spasi, simbol, huruf besar, dan strip ganda", () => {
      expect(slugify("  Matic 125cc - AB 1234 CD! ")).toBe("matic-125cc-ab-1234-cd");
      expect(slugify("---Honda   Vario__160---")).toBe("honda-vario-160");
      expect(slugify("Café Racer 250")).toBe("cafe-racer-250");
    });

    it("mengembalikan string kosong bila tidak ada karakter alfanumerik", () => {
      expect(slugify("   --- !!!   ")).toBe("");
    });
  });

  describe("resolveUnitSlug", () => {
    it("memakai slug yang diisi user bila tidak kosong", () => {
      expect(resolveUnitSlug("Matic 125", "AB 1234 CD", "  custom-slug-1  ")).toBe("custom-slug-1");
    });

    it("membentuk slug otomatis dari tipe + platNomor bila slug kosong", () => {
      expect(resolveUnitSlug("Matic 125cc", "AB 1234 CD", "")).toBe("matic-125cc-ab-1234-cd");
      expect(resolveUnitSlug("NMAX 155", "B 12 A", "   ")).toBe("nmax-155-b-12-a");
      expect(resolveUnitSlug("Beat Street", "AB 9999 XY")).toBe("beat-street-ab-9999-xy");
    });
  });

  describe("unitSchema", () => {
    it("menerima input valid serta melakukan trim dan uppercase pada platNomor", () => {
      const parsed = unitSchema.safeParse({
        platNomor: "  ab 1234 cd  ",
        tipe: "  Honda Vario 160  ",
        slug: "",
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.platNomor).toBe("AB 1234 CD");
        expect(parsed.data.tipe).toBe("Honda Vario 160");
        expect(parsed.data.slug).toBe("");
      }
    });

    it("menerima berbagai format plat Indonesia yang sesuai regex", () => {
      for (const plat of ["B 1 A", "AB1234CD", "D 9999", "F 42 XYZ"]) {
        const res = unitSchema.safeParse({
          platNomor: plat,
          tipe: "Scoopy",
        });
        expect(res.success).toBe(true);
      }
    });

    it("menolak platNomor kosong atau hanya spasi dengan pesan wajib diisi", () => {
      for (const emptyPlat of ["", "   "]) {
        const res = unitSchema.safeParse({
          platNomor: emptyPlat,
          tipe: "Vario 125",
        });
        expect(res.success).toBe(false);
        if (!res.success) {
          expect(res.error.flatten().fieldErrors.platNomor).toContain("Plat nomor wajib diisi");
        }
      }
    });

    it("menolak platNomor yang tidak sesuai format", () => {
      for (const badPlat of ["1234", "ABC 1234", "AB 12345 CD", "AB 1234 ABCD", "AB-1234-CD"]) {
        const res = unitSchema.safeParse({
          platNomor: badPlat,
          tipe: "Vario 125",
        });
        expect(res.success).toBe(false);
        if (!res.success) {
          expect(res.error.flatten().fieldErrors.platNomor?.[0]).toContain(
            "Format plat tidak valid"
          );
        }
      }
    });

    it("menolak tipe kosong, hanya spasi, kurang dari 2 karakter, atau lebih dari 50 karakter", () => {
      for (const shortTipe of ["", "   ", "A", " A "]) {
        const res = unitSchema.safeParse({
          platNomor: "AB 1234 CD",
          tipe: shortTipe,
        });
        expect(res.success).toBe(false);
        if (!res.success) {
          expect(res.error.flatten().fieldErrors.tipe).toContain("Tipe motor minimal 2 karakter");
        }
      }

      const longRes = unitSchema.safeParse({
        platNomor: "AB 1234 CD",
        tipe: "X".repeat(51),
      });
      expect(longRes.success).toBe(false);
      if (!longRes.success) {
        expect(longRes.error.flatten().fieldErrors.tipe).toContain(
          "Tipe motor maksimal 50 karakter"
        );
      }
    });

    it("memvalidasi slug opsional dan menolak karakter di luar a-z, 0-9, dan -", () => {
      expect(
        unitSchema.safeParse({
          platNomor: "AB 1234 CD",
          tipe: "Vario 125",
          slug: undefined,
        }).success
      ).toBe(true);

      expect(
        unitSchema.safeParse({
          platNomor: "AB 1234 CD",
          tipe: "Vario 125",
          slug: "   ",
        }).success
      ).toBe(true);

      expect(
        unitSchema.safeParse({
          platNomor: "AB 1234 CD",
          tipe: "Vario 125",
          slug: "vario-125-ab-1234-cd",
        }).success
      ).toBe(true);

      for (const badSlug of ["Vario-125", "vario_125", "vario 125"]) {
        const res = unitSchema.safeParse({
          platNomor: "AB 1234 CD",
          tipe: "Vario 125",
          slug: badSlug,
        });
        expect(res.success).toBe(false);
        if (!res.success) {
          expect(res.error.flatten().fieldErrors.slug).toContain(
            "Slug hanya boleh huruf kecil, angka, dan strip (-)"
          );
        }
      }
    });
  });
});
