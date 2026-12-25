import { Prisma } from "@prisma/client";

/**
 * Mengecek apakah error dari Prisma adalah pelanggaran Unique Constraint (P2002).
 * Contoh: Plat nomor atau Slug yang sudah ada.
 */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Mengambil nama field yang melanggar Unique Constraint (P2002).
 */
export function uniqueViolationField(error: unknown): string | null {
  if (!isUniqueViolation(error)) return null;
  const prismaError = error as Prisma.PrismaClientKnownRequestError;
  const target = String(prismaError.meta?.target);
  return target;
}

/**
 * Mengecek apakah error dari Prisma adalah pelanggaran Exclusion Constraint (EXCLUDE).
 * PostgreSQL mengembalikan SQLSTATE 23P01.
 * Di Prisma 7 + PrismaPg, error ini biasanya dibungkus dalam `P2039` atau `PrismaClientUnknownRequestError`.
 * Kita mengecek pesan string dan meta untuk berjaga-jaga.
 */
export function isExclusionViolation(error: unknown): boolean {
  if (!error) return false;

  // 1. Cek jika dilempar sebagai PrismaClientKnownRequestError (P2039 / P2002 kadang-kadang)
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const errorStr = JSON.stringify(error);
    if (
      error.code === "P2039" ||
      error.code === "P2010" ||
      errorStr.includes("23P01") ||
      errorStr.includes("no_overlap_bookings")
    ) {
      return true;
    }
  }

  // 2. Cek jika dilempar sebagai Error biasa (PrismaClientUnknownRequestError)
  if (error instanceof Error) {
    const msg = error.message;
    if (
      msg.includes("23P01") ||
      msg.includes("no_overlap_bookings") ||
      msg.includes("conflicting key value violates exclusion constraint")
    ) {
      return true;
    }
  }

  // 3. Cek object generic (jika dari driver adapter langsung)
  const genericError = error as { code?: string; message?: string; meta?: unknown };
  if (genericError?.code === "23P01") return true;
  if (genericError?.message?.includes("23P01")) return true;
  if (genericError?.message?.includes("no_overlap_bookings")) return true;

  return false;
}
