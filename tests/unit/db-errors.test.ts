import { describe, it, expect } from "vitest";
import { Prisma } from "@prisma/client";
import { isExclusionViolation } from "@/lib/db-errors";

describe("DB Errors Utility (BKG-005)", () => {
  it("harus mendeteksi PrismaClientKnownRequestError dengan code P2039 (Prisma 7 + Adapter Pg)", () => {
    // Mensimulasikan bentuk error asli dari PostgreSQL saat EXCLUDE violation terjadi
    const error = new Prisma.PrismaClientKnownRequestError(
      'Database error. Code: `23P01`. Message: `conflicting key value violates exclusion constraint "no_overlap_bookings"`',
      {
        code: "P2039",
        clientVersion: "7.10.1",
        meta: {
          modelName: "Booking",
          driverAdapterError: {
            message: 'conflicting key value violates exclusion constraint "no_overlap_bookings"',
            cause: { message: "23P01" },
          },
        },
      }
    );

    expect(isExclusionViolation(error)).toBe(true);
  });

  it("harus mendeteksi PrismaClientKnownRequestError dengan code P2010 (Raw SQL format)", () => {
    const error = new Prisma.PrismaClientKnownRequestError(
      "Raw query failed. Code: `23P01`. Message: `conflicting key value violates exclusion constraint`",
      {
        code: "P2010",
        clientVersion: "6.0.0",
      }
    );

    expect(isExclusionViolation(error)).toBe(true);
  });

  it("harus mendeteksi PrismaClientUnknownRequestError (jika driver adapter melempar error mentah)", () => {
    const error = new Prisma.PrismaClientUnknownRequestError(
      'conflicting key value violates exclusion constraint "no_overlap_bookings"',
      { clientVersion: "7.10.1" }
    );

    expect(isExclusionViolation(error)).toBe(true);
  });

  it("harus mendeteksi objek Error generic dengan string '23P01'", () => {
    const error = new Error("Terjadi kesalahan: 23P01");
    expect(isExclusionViolation(error)).toBe(true);
  });

  it("harus mendeteksi objek generic dengan string 'no_overlap_bookings'", () => {
    const error = new Error('violates constraint "no_overlap_bookings"');
    expect(isExclusionViolation(error)).toBe(true);
  });

  it("harus mengembalikan false untuk error yang tidak berkaitan", () => {
    const error = new Error("Network error: connection timeout");
    expect(isExclusionViolation(error)).toBe(false);
  });

  it("harus mengembalikan false jika nilainya null atau undefined", () => {
    expect(isExclusionViolation(null)).toBe(false);
    expect(isExclusionViolation(undefined)).toBe(false);
  });
});
