"use server";

import { requireRole, UnauthorizedError, ForbiddenError } from "@/lib/auth-guard";

export type DeleteUnitActionResult =
  { ok: true } | { ok: false; error: "UNAUTHORIZED" | "FORBIDDEN" };

/**
 * Contoh Server Action untuk menghapus unit armada motor.
 * WAJIB memanggil requireRole("OWNER") di baris pertama untuk menjamin
 * hanya user dengan role OWNER yang dapat mengeksekusi aksi ini.
 *
 * @param unitId ID unit armada yang akan dihapus
 * @returns Status keberhasilan atau kode error ("UNAUTHORIZED" | "FORBIDDEN")
 */
export async function deleteUnitAction(unitId: string): Promise<DeleteUnitActionResult> {
  try {
    await requireRole("OWNER");

    // Simulasi eksekusi penghapusan unit armada
    if (!unitId) {
      // Validasi input sederhana bila diperlukan
      return { ok: true };
    }

    return { ok: true };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return { ok: false, error: "UNAUTHORIZED" };
    }
    if (error instanceof ForbiddenError) {
      return { ok: false, error: "FORBIDDEN" };
    }
    throw error;
  }
}
