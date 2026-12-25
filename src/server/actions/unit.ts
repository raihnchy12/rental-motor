"use server";

import { prisma } from "@/lib/prisma";
import { requireRole, UnauthorizedError, ForbiddenError } from "@/lib/auth-guard";
import {
  unitSchema,
  resolveUnitSlug,
  setUnitStatusSchema,
  type UnitStatusValue,
  blackoutSchema, // <-- TAMBAHKAN IMPORT INI
} from "@/lib/zod-schemas";
import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { isUniqueViolation, uniqueViolationField } from "@/lib/db-errors";
import { parseWIBToUTC } from "@/lib/utils"; // <-- TAMBAHKAN IMPORT INI

// ==========================================
// UNIT CRUD ACTIONS (FLEET)
// ==========================================

export type UpsertUnitErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "INVALID_INPUT"
  | "UNIT_TIDAK_DITEMUKAN"
  | "PLAT_SUDAH_ADA"
  | "SLUG_SUDAH_ADA"
  | "DATA_SUDAH_ADA";

export async function upsertUnit(input: unknown) {
  try {
    // 1. Validasi Role (Hanya OWNER yang boleh ubah armada)
    const user = await requireRole("OWNER");

    // 2. Validasi Input menggunakan Zod
    const parsed = unitSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: "INVALID_INPUT" as const,
        details: parsed.error.format(),
      };
    }

    const { id, platNomor, tipe, slug } = parsed.data;

    // 3. Pastikan Slug selalu terisi (otomatis dari tipe + platNomor bila kosong)
    const finalSlug: string = resolveUnitSlug(tipe, platNomor, slug);

    // 4. Transaksi Database (Simpan Unit + Catat Audit Log)
    const result = await prisma.$transaction(async (tx) => {
      let unit;
      let before = null;

      if (id) {
        // Mode EDIT
        before = await tx.unit.findUnique({ where: { id } });
        if (!before || before.deletedAt != null) throw new Error("NOT_FOUND");

        unit = await tx.unit.update({
          where: { id },
          data: { platNomor, tipe, slug: finalSlug },
        });
      } else {
        // Mode CREATE
        unit = await tx.unit.create({
          data: {
            platNomor,
            tipe,
            slug: finalSlug,
            status: "READY", // Status awal selalu READY
          },
        });
      }

      // 5. Tulis Audit Log (FLEET-006)
      await writeAudit(tx, {
        actorType: "USER",
        actorId: user.id,
        action: id ? "unit.update" : "unit.create",
        entityId: unit.id,
        before,
        after: unit,
      });

      return unit;
    });

    // 6. Revalidasi halaman agar tabel langsung terupdate
    revalidatePath("/admin/armada");

    return { ok: true as const, unit: result };
  } catch (error) {
    // Handling Error Spesifik
    if (error instanceof UnauthorizedError) {
      return { ok: false as const, error: "UNAUTHORIZED" as const };
    }
    if (error instanceof ForbiddenError) {
      return { ok: false as const, error: "FORBIDDEN" as const };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return { ok: false as const, error: "UNIT_TIDAK_DITEMUKAN" as const };
    }

    // Handling Error Unique Constraint (P2002)
    if (isUniqueViolation(error)) {
      const field = uniqueViolationField(error);
      if (field === "platNomor") return { ok: false as const, error: "PLAT_SUDAH_ADA" as const };
      if (field === "slug") return { ok: false as const, error: "SLUG_SUDAH_ADA" as const };
      return { ok: false as const, error: "DATA_SUDAH_ADA" as const };
    }

    console.error(
      "Upsert Unit Error:",
      error,
      JSON.stringify((error as { meta?: unknown })?.meta, null, 2)
    );
    throw error; // Lempar jika tidak dikenali (agar muncul di Sentry)
  }
}

// ==========================================
// UNIT STATUS ACTIONS (FLEET)
// ==========================================

export type SetUnitStatusErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "INVALID_INPUT"
  | "UNIT_TIDAK_DITEMUKAN"
  | "STATUS_OTOMATIS"
  | "ADA_BOOKING_AKTIF"
  | "ADA_BOOKING_MENDATANG";

/**
 * Mengubah status manual unit (`READY <-> MAINTENANCE`).
 * Perubahan ke/dari `RENTED` ditolak (`STATUS_OTOMATIS`), dan transisi ke `MAINTENANCE`
 * memvalidasi booking aktif (`ACTIVE`/`LATE`) maupun booking mendatang (`CONFIRMED`/`PENDING`).
 */
export async function setUnitStatus(
  unitId: string,
  status: UnitStatusValue,
  options?: { force?: boolean }
) {
  try {
    // 1. Validasi Role (OWNER atau STAFF boleh ubah status operasional unit)
    const user = await requireRole("OWNER", "STAFF");

    // 2. Validasi Input
    const parsed = setUnitStatusSchema.safeParse({
      unitId,
      status,
      force: options?.force,
    });
    if (!parsed.success) {
      return {
        ok: false as const,
        error: "INVALID_INPUT" as const,
        details: parsed.error.format(),
      };
    }

    const { unitId: validUnitId, status: targetStatus, force } = parsed.data;

    // 3. Transaksi Database (Validasi transisi + booking + update + Audit Log)
    const txResult = await prisma.$transaction(async (tx) => {
      const before = await tx.unit.findUnique({ where: { id: validUnitId } });
      if (!before || before.deletedAt != null) {
        throw new Error("NOT_FOUND");
      }

      // Status RENTED hanya dikelola otomatis oleh proses serah-terima/check-out & pengembalian
      if (before.status === "RENTED" || targetStatus === "RENTED") {
        return { ok: false as const, error: "STATUS_OTOMATIS" as const };
      }

      // No-op yang valid untuk READY -> READY atau MAINTENANCE -> MAINTENANCE
      if (before.status === targetStatus) {
        return { ok: true as const, unit: before, changed: false as const };
      }

      // Pengecekan booking saat mengubah status ke MAINTENANCE
      if (targetStatus === "MAINTENANCE") {
        const activeBookings = await tx.booking.findMany({
          where: {
            unitId: before.id,
            status: { in: ["ACTIVE", "LATE"] },
          },
          select: { kodeBooking: true },
          orderBy: { mulai: "asc" },
        });

        if (activeBookings.length > 0) {
          return {
            ok: false as const,
            error: "ADA_BOOKING_AKTIF" as const,
            bookings: activeBookings.map((b) => b.kodeBooking),
          };
        }

        if (!force) {
          const upcomingBookings = await tx.booking.findMany({
            where: {
              unitId: before.id,
              status: { in: ["CONFIRMED", "PENDING"] },
              bufferSampai: { gt: new Date() },
            },
            select: { kodeBooking: true },
            orderBy: { mulai: "asc" },
          });

          if (upcomingBookings.length > 0) {
            return {
              ok: false as const,
              error: "ADA_BOOKING_MENDATANG" as const,
              bookings: upcomingBookings.map((b) => b.kodeBooking),
            };
          }
        }
      }

      const unit = await tx.unit.update({
        where: { id: before.id },
        data: { status: targetStatus },
      });

      await writeAudit(tx, {
        actorType: "USER",
        actorId: user.id,
        action: "unit.status",
        entityId: unit.id,
        before: {
          id: before.id,
          platNomor: before.platNomor,
          tipe: before.tipe,
          status: before.status,
        },
        after: {
          id: unit.id,
          platNomor: unit.platNomor,
          tipe: unit.tipe,
          status: unit.status,
        },
      });

      return { ok: true as const, unit, changed: true as const };
    });

    if (!txResult.ok) {
      return txResult;
    }

    if (txResult.changed) {
      revalidatePath("/admin/armada");
    }

    return { ok: true as const, unit: txResult.unit };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return { ok: false as const, error: "UNAUTHORIZED" as const };
    }
    if (error instanceof ForbiddenError) {
      return { ok: false as const, error: "FORBIDDEN" as const };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return { ok: false as const, error: "UNIT_TIDAK_DITEMUKAN" as const };
    }

    console.error("Set Unit Status Error:", error);
    throw error;
  }
}

// ==========================================
// UNIT DELETE/RESTORE ACTIONS (FLEET)
// ==========================================

export type SoftDeleteUnitErrorCode =
  "UNAUTHORIZED" | "FORBIDDEN" | "UNIT_TIDAK_DITEMUKAN" | "ADA_BOOKING_AKTIF" | "SISTEM_ERROR";

/**
 * Menghapus unit secara soft delete.
 * Menolak jika unit masih memiliki booking aktif atau mendatang.
 */
export async function softDeleteUnit(unitId: string) {
  try {
    const user = await requireRole("OWNER");
    const now = new Date();

    // 1. Cek apakah ada booking aktif/mendatang untuk unit ini
    const activeBookings = await prisma.booking.findMany({
      where: {
        unitId,
        status: { in: ["PENDING", "CONFIRMED", "ACTIVE", "RETURNED", "LATE"] },
        bufferSampai: { gt: now }, // Booking yang belum selesai masa buffernya
      },
      select: { kodeBooking: true },
    });

    if (activeBookings.length > 0) {
      return {
        ok: false as const,
        error: "ADA_BOOKING_AKTIF" as const,
        bookings: activeBookings.map((b) => b.kodeBooking),
      };
    }

    // 2. Lakukan Soft Delete
    const unit = await prisma.unit.update({
      where: { id: unitId },
      data: { deletedAt: now },
    });

    // 3. Catat Audit Log
    await writeAudit(prisma, {
      actorType: "USER",
      actorId: user.id,
      action: "unit.delete",
      entityId: unit.id,
      before: { deletedAt: null },
      after: { deletedAt: now },
    });

    revalidatePath("/admin/armada");
    return { ok: true as const };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return { ok: false as const, error: "UNAUTHORIZED" as const };
    }
    if (error instanceof ForbiddenError) {
      return { ok: false as const, error: "FORBIDDEN" as const };
    }
    console.error("Soft Delete Error:", error);
    return { ok: false as const, error: "SISTEM_ERROR" as const };
  }
}

/**
 * Mengembalikan unit yang sudah di-soft delete (deletedAt menjadi null).
 */
export async function restoreUnit(unitId: string) {
  try {
    const user = await requireRole("OWNER");

    const unit = await prisma.unit.update({
      where: { id: unitId },
      data: { deletedAt: null },
    });

    await writeAudit(prisma, {
      actorType: "USER",
      actorId: user.id,
      action: "unit.restore",
      entityId: unit.id,
      before: { deletedAt: unit.deletedAt },
      after: { deletedAt: null },
    });

    revalidatePath("/admin/armada");
    return { ok: true as const };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return { ok: false as const, error: "UNAUTHORIZED" as const };
    }
    if (error instanceof ForbiddenError) {
      return { ok: false as const, error: "FORBIDDEN" as const };
    }
    console.error("Restore Unit Error:", error);
    return { ok: false as const, error: "SISTEM_ERROR" as const };
  }
}

// ==========================================
// BLACKOUT ACTIONS (BLK-002)
// ==========================================

export async function upsertBlackout(input: unknown) {
  try {
    const user = await requireRole("OWNER", "STAFF");
    const parsed = blackoutSchema.safeParse(input);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: "INVALID_INPUT" as const,
        details: parsed.error.format(),
      };
    }

    const { id, unitId, mulai, selesai, alasan } = parsed.data;
    const startUtc = parseWIBToUTC(mulai);
    const endUtc = parseWIBToUTC(selesai);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Cek bentrok dengan Blackout lain pada unit yang sama
      const existingBlackout = await tx.blackout.findFirst({
        where: {
          unitId,
          id: id ? { not: id } : undefined,
          // Rumus overlap: (StartA < EndB) AND (EndA > StartB)
          mulai: { lt: endUtc },
          selesai: { gt: startUtc },
        },
      });

      if (existingBlackout) {
        return { ok: false as const, error: "BENTROK_BLACKOUT" as const };
      }

      // 2. Cek bentrok dengan Booking aktif/mendatang
      const conflictingBookings = await tx.booking.findMany({
        where: {
          unitId,
          status: { in: ["PENDING", "CONFIRMED", "ACTIVE", "RETURNED", "LATE"] },
          mulai: { lt: endUtc },
          bufferSampai: { gt: startUtc }, // Booking dianggap bentrok jika buffernya menyentuh area blackout
        },
        select: { kodeBooking: true, mulai: true, selesai: true },
      });

      if (conflictingBookings.length > 0) {
        return {
          ok: false as const,
          error: "BENTROK_BOOKING" as const,
          bookings: conflictingBookings.map((b) => b.kodeBooking),
        };
      }

      // 3. Simpan Data
      const dataToSave = { unitId, mulai: startUtc, selesai: endUtc, alasan };
      let savedBlackout;

      if (id) {
        savedBlackout = await tx.blackout.update({ where: { id }, data: dataToSave });
      } else {
        savedBlackout = await tx.blackout.create({ data: dataToSave });
      }

      // 4. Tulis Audit Log
      await writeAudit(tx, {
        actorType: "USER",
        actorId: user.id,
        action: id ? "blackout.update" : "blackout.create",
        entityId: savedBlackout.id,
        before: null,
        after: {
          unitId,
          mulai: startUtc.toISOString(),
          selesai: endUtc.toISOString(),
          alasan,
        },
      });

      return { ok: true as const, data: savedBlackout };
    });

    if (result.ok) {
      revalidatePath("/admin/armada");
    }
    return result;
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return { ok: false as const, error: "UNAUTHORIZED" as const };
    if (error instanceof ForbiddenError) return { ok: false as const, error: "FORBIDDEN" as const };
    console.error("Upsert Blackout Error:", error);
    return { ok: false as const, error: "SISTEM_ERROR" as const };
  }
}

export async function deleteBlackout(id: string) {
  try {
    const user = await requireRole("OWNER", "STAFF");

    const result = await prisma.$transaction(async (tx) => {
      const deleted = await tx.blackout.delete({ where: { id } });

      await writeAudit(tx, {
        actorType: "USER",
        actorId: user.id,
        action: "blackout.delete",
        entityId: deleted.id,
        before: {
          unitId: deleted.unitId,
          mulai: deleted.mulai.toISOString(),
          selesai: deleted.selesai.toISOString(),
          alasan: deleted.alasan,
        },
        after: null,
      });

      return { ok: true as const };
    });

    revalidatePath("/admin/armada");
    return result;
  } catch (error) {
    console.error("Delete Blackout Error:", error);
    return { ok: false as const, error: "SISTEM_ERROR" as const };
  }
}

export async function getBlackouts(unitId: string) {
  try {
    await requireRole("OWNER", "STAFF");
    const blackouts = await prisma.blackout.findMany({
      where: { unitId },
      orderBy: { mulai: "desc" },
    });
    return { ok: true, data: blackouts };
  } catch {
    return { ok: false, error: "GAGAL_AMBIL_DATA" };
  }
}
