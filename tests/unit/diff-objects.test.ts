import { describe, it, expect } from "vitest";
import { diffObjects } from "@/lib/utils";

describe("diffObjects", () => {
  it("mengembalikan array kosong untuk objek identik", () => {
    const a = { hargaPerJam: 10000, hargaHarian: 150000 };
    const b = { hargaPerJam: 10000, hargaHarian: 150000 };
    expect(diffObjects(a, b)).toEqual([]);
  });

  it("mendeteksi satu field yang berubah", () => {
    const before = { hargaPerJam: 10000, hargaHarian: 150000 };
    const after = { hargaPerJam: 15000, hargaHarian: 150000 };
    expect(diffObjects(before, after)).toEqual([{ field: "hargaPerJam", dari: 10000, ke: 15000 }]);
  });

  it("mengabaikan id, createdAt, version, changeReason, scope, scopeKey", () => {
    const before = {
      id: "a",
      version: 1,
      createdAt: "2025-01-01T00:00:00Z",
      changeReason: "seed",
      scope: "GLOBAL",
      scopeKey: null,
      hargaPerJam: 10000,
    };
    const after = {
      id: "b",
      version: 2,
      createdAt: "2025-02-01T00:00:00Z",
      changeReason: "edit",
      scope: "GLOBAL",
      scopeKey: null,
      hargaPerJam: 10000,
    };
    expect(diffObjects(before, after)).toEqual([]);
  });

  it("flatten nested object dengan dot-notation", () => {
    const before = {
      dendaTier: { blokMenit: 15, nominalPerBlok: 5000, hitungSetelahGrace: true },
    };
    const after = {
      dendaTier: { blokMenit: 30, nominalPerBlok: 5000, hitungSetelahGrace: true },
    };
    expect(diffObjects(before, after)).toEqual([
      { field: "dendaTier.blokMenit", dari: 15, ke: 30 },
    ]);
  });

  it("mendeteksi field yang baru ditambahkan (before null)", () => {
    const diffs = diffObjects(null, { hargaPerJam: 10000, hargaMinimum: null });
    expect(diffs).toEqual([
      { field: "hargaMinimum", dari: undefined, ke: null },
      { field: "hargaPerJam", dari: undefined, ke: 10000 },
    ]);
  });

  it("mendeteksi field yang dihapus (after null)", () => {
    const diffs = diffObjects({ hargaMinimum: 200000 }, null);
    expect(diffs).toEqual([{ field: "hargaMinimum", dari: 200000, ke: undefined }]);
  });

  it("menangani perubahan Date", () => {
    const before = { effectiveFrom: new Date("2026-01-01T00:00:00Z") };
    const after = { effectiveFrom: new Date("2026-02-01T00:00:00Z") };
    const diffs = diffObjects(before, after);
    expect(diffs).toHaveLength(0); // effectiveFrom diabaikan
  });

  it("mendeteksi perubahan beberapa field sekaligus", () => {
    const before = { hargaPerJam: 10000, diskonMingguan: 10, graceMenit: 15 };
    const after = { hargaPerJam: 15000, diskonMingguan: 10, graceMenit: 30 };
    expect(diffObjects(before, after)).toEqual([
      { field: "graceMenit", dari: 15, ke: 30 },
      { field: "hargaPerJam", dari: 10000, ke: 15000 },
    ]);
  });
});
