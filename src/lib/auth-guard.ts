import { auth } from "@/auth";
import type { Session } from "next-auth";

export type Role = "OWNER" | "STAFF";

export class UnauthorizedError extends Error {
  constructor(message = "Unauthorized: Sesi tidak ditemukan atau kedaluwarsa") {
    super(message);
    this.name = "UnauthorizedError";
    Object.setPrototypeOf(this, UnauthorizedError.prototype);
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Forbidden: Anda tidak memiliki akses ke sumber daya ini") {
    super(message);
    this.name = "ForbiddenError";
    Object.setPrototypeOf(this, ForbiddenError.prototype);
  }
}

/**
 * Validasi bahwa pengguna sedang login dan memiliki sesi aktif.
 *
 * PERINGATAN KEAMANAN:
 * Fungsi ini WAJIB dipanggil di baris pertama SETIAP Server Action admin
 * atau endpoint internal untuk mencegah akses tanpa autentikasi (unauthorized).
 *
 * @throws {UnauthorizedError} Jika tidak ada sesi aktif atau user belum login.
 * @returns Pengguna sesi yang terautentikasi (Session["user"]).
 */
export async function requireUser(): Promise<NonNullable<Session["user"]>> {
  const session = await auth();

  if (!session?.user) {
    throw new UnauthorizedError();
  }

  return session.user;
}

/**
 * Validasi bahwa pengguna sedang login dan memiliki salah satu role yang diizinkan.
 *
 * PERINGATAN KEAMANAN:
 * Fungsi ini WAJIB dipanggil di baris pertama SETIAP Server Action admin
 * yang memerlukan otorisasi role tertentu (misal: "OWNER" atau "STAFF")
 * untuk mencegah pelanggaran hak akses (privilege escalation).
 *
 * @param roles Daftar role yang diizinkan mengakses action ("OWNER" | "STAFF").
 * @throws {UnauthorizedError} Jika pengguna belum login atau sesi tidak aktif.
 * @throws {ForbiddenError} Jika role pengguna tidak termasuk dalam daftar role yang diizinkan.
 * @returns Pengguna sesi terautentikasi yang memenuhi syarat role.
 */
export async function requireRole(...roles: Role[]): Promise<NonNullable<Session["user"]>> {
  const user = await requireUser();

  if (!roles.includes(user.role)) {
    throw new ForbiddenError();
  }

  return user;
}
