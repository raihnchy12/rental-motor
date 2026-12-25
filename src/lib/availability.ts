import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type BentrokAlasan = "BOOKING" | "BLACKOUT" | "MAINTENANCE" | "UNIT_TIDAK_AKTIF" | null;

export interface CekBentrokResult {
  bentrok: boolean;
  alasan: BentrokAlasan;
}

/**
 * Mengecek apakah suatu unit bisa disewa pada rentang waktu tertentu.
 *
 * ⚠️ PENTING: Ini adalah PRE-CHECK untuk UX (menampilkan pesan error yang ramah,
 * mematikan tombol di kalender, dsb).
 *
 * JAMINAN anti double-booking SEBENARNYA ada di constraint database:
 *   `EXCLUDE USING gist ("unitId" WITH =, "periode" WITH &&)`
 *
 * Kenapa begitu?
 * - `cekBentrok` memakai SELECT, yang RENTAN race condition.
 * - Dua request paralel bisa sama-sama lolos `cekBentrok`, lalu salah satunya
 *   ditolak oleh EXCLUDE saat INSERT. Itu yang benar — cekBentrok hanya menyalin
 *   keputusan untuk UX. JANGAN PERNAH mengandalkan cekBentrok saja.
 *
 * Lihat `createBooking` (BKG-003) untuk contoh pemakaian yang benar:
 *   1. panggil cekBentrok → kalau bentrok, tolak cepat (UX)
 *   2. tetap lakukan insert → biarkan EXCLUDE menolak jika balapan
 *   3. petakan error 23P01 ke SLOT_BENTROK
 *
 * @param unitId ID Unit motor
 * @param mulai Waktu mulai (UTC)
 * @param bufferSampai Waktu selesai + buffer (UTC)
 * @param opts.excludeBookingId Digunakan untuk perpanjangan sewa (extend)
 *                             atau relokasi, agar tidak mendeteksi dirinya sendiri.
 * @returns { bentrok, alasan }
 */
export async function cekBentrok(
  unitId: string,
  mulai: Date,
  bufferSampai: Date,
  opts: { excludeBookingId?: string } = {}
): Promise<CekBentrokResult> {
  // 1. Cek Unit aktif dan tidak dalam masa maintenance
  const unit = await prisma.unit.findUnique({
    where: { id: unitId },
    select: { status: true, deletedAt: true },
  });

  if (!unit || unit.deletedAt !== null) {
    return { bentrok: true, alasan: "UNIT_TIDAK_AKTIF" };
  }

  if (unit.status === "MAINTENANCE") {
    return { bentrok: true, alasan: "MAINTENANCE" };
  }

  // 2. Cek bentrok dengan Blackout (rentang tumpang tindih)
  const blackout = await prisma.blackout.findFirst({
    where: {
      unitId,
      mulai: { lt: bufferSampai },
      selesai: { gt: mulai },
    },
  });

  if (blackout) {
    return { bentrok: true, alasan: "BLACKOUT" };
  }

  // 3. Cek bentrok dengan Booking aktif/mendatang menggunakan raw query tstzrange
  //    Parameterized via Prisma.sql (aman dari SQL injection).
  const excludeCondition = opts.excludeBookingId
    ? Prisma.sql`AND "id" != ${opts.excludeBookingId}`
    : Prisma.empty;

  const bookingBentrok = await prisma.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS(
      SELECT 1 FROM "Booking"
      WHERE "unitId" = ${unitId}
        AND "status" IN ('PENDING', 'CONFIRMED', 'ACTIVE', 'RETURNED', 'LATE')
        AND tstzrange("mulai", "bufferSampai", '[)')
            && tstzrange(${mulai}::timestamptz, ${bufferSampai}::timestamptz, '[)')
        ${excludeCondition}
    ) as exists
  `;

  if (bookingBentrok.length > 0 && bookingBentrok[0]?.exists) {
    return { bentrok: true, alasan: "BOOKING" };
  }

  return { bentrok: false, alasan: null };
}

export interface BlockedRange {
  mulai: Date;
  selesai: Date;
  alasan: "BOOKING" | "BLACKOUT";
  kode?: string;
}

/**
 * Mendapatkan semua rentang waktu terblokir (Booking + Blackout) untuk unit tertentu.
 * Digunakan oleh kalender publik (AVL-004) untuk mematikan tanggal.
 */
export async function getBlockedRanges(
  unitId: string,
  from: Date,
  to: Date
): Promise<BlockedRange[]> {
  const bookings = await prisma.booking.findMany({
    where: {
      unitId,
      status: { in: ["PENDING", "CONFIRMED", "ACTIVE", "RETURNED", "LATE"] },
      mulai: { lt: to },
      bufferSampai: { gt: from },
    },
    select: { kodeBooking: true, mulai: true, bufferSampai: true },
  });

  const blackouts = await prisma.blackout.findMany({
    where: {
      unitId,
      mulai: { lt: to },
      selesai: { gt: from },
    },
    select: { mulai: true, selesai: true },
  });

  const ranges: BlockedRange[] = [
    ...bookings.map((b) => ({
      mulai: b.mulai,
      selesai: b.bufferSampai,
      alasan: "BOOKING" as const,
      kode: b.kodeBooking,
    })),
    ...blackouts.map((b) => ({
      mulai: b.mulai,
      selesai: b.selesai,
      alasan: "BLACKOUT" as const,
    })),
  ];

  return ranges.sort((a, b) => a.mulai.getTime() - b.mulai.getTime());
}

/**
 * Menghitung tanggal-tanggal (WIB, YYYY-MM-DD) dalam `bulan` yang sepenuhnya terblokir
 * untuk unit tertentu.
 *
 * Tanggal dianggap "sepenuhnya terblokir" jika rentang [00:00 WIB, 24:00 WIB) dari
 * tanggal tersebut 100% tertutup oleh minimal satu rentang blackout/booking, atau
 * gabungan dari beberapa rentang yang saling menyambung.
 *
 * Digunakan oleh mode "kalender" di API (AVL-002).
 *
 * @param unitId ID unit
 * @param bulan Format "YYYY-MM"
 * @returns Array string tanggal "YYYY-MM-DD" yang terblokir penuh
 */
export async function computeBlockedDatesInMonth(unitId: string, bulan: string): Promise<string[]> {
  const [yearStr, monthStr] = bulan.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month || month < 1 || month > 12) {
    throw new Error(`Format bulan tidak valid: ${bulan}`);
  }

  // Batas awal & akhir bulan dalam WIB, dikonversi ke UTC untuk query DB
  const startUtc = new Date(`${yearStr}-${monthStr}-01T00:00:00+07:00`);
  const lastDay = new Date(year, month, 0).getDate(); // hari terakhir bulan
  const endUtc = new Date(
    `${yearStr}-${monthStr}-${String(lastDay).padStart(2, "0")}T23:59:59+07:00`
  );

  // Ambil semua rentang terblokir dalam bulan tersebut (plus 1 hari margin)
  const marginStart = new Date(startUtc.getTime() - 24 * 60 * 60 * 1000);
  const marginEnd = new Date(endUtc.getTime() + 24 * 60 * 60 * 1000);
  const ranges = await getBlockedRanges(unitId, marginStart, marginEnd);

  // Konversi ke rentang ms untuk merge
  const rangesMs = ranges.map((r) => ({
    start: r.mulai.getTime(),
    end: r.selesai.getTime(),
  }));

  // Gabungkan rentang yang overlap/bersambung → memudahkan cek "tertutup penuh"
  rangesMs.sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const r of rangesMs) {
    if (merged.length === 0 || merged[merged.length - 1]!.end < r.start) {
      merged.push({ ...r });
    } else {
      merged[merged.length - 1]!.end = Math.max(merged[merged.length - 1]!.end, r.end);
    }
  }

  // Iterasi tiap tanggal dalam bulan (WIB)
  const blockedDates: string[] = [];
  for (let d = 1; d <= lastDay; d++) {
    const dd = String(d).padStart(2, "0");
    const dayStartUtc = new Date(`${yearStr}-${monthStr}-${dd}T00:00:00+07:00`).getTime();
    const dayEndUtc = dayStartUtc + 24 * 60 * 60 * 1000; // 24 jam

    const fullyCovered = merged.some((m) => m.start <= dayStartUtc && m.end >= dayEndUtc);
    if (fullyCovered) {
      blockedDates.push(`${yearStr}-${monthStr}-${dd}`);
    }
  }

  return blockedDates;
}
