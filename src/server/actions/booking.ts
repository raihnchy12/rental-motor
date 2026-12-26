"use server";

import { prisma } from "@/lib/prisma";
import { bookingSchema, cekBookingSchema } from "@/lib/zod-schemas";
import { resolvePolicy } from "@/lib/policy";
import { toSnapshot } from "@/lib/policy-core";
import { validateBookingWindow, hitungHarga } from "@/lib/pricing";
import { cekBentrok } from "@/lib/availability";
import { writeAudit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { generateKode } from "@/lib/utils";
import { isExclusionViolation, isUniqueViolation, uniqueViolationField } from "@/lib/db-errors";
import { verifyTurnstile } from "@/lib/turnstile";
import { rateLimit } from "@/lib/rate-limit";
import type { BookingLookupResult } from "@/types";
import { Prisma } from "@prisma/client";

function safeRevalidate(paths: string[]) {
  try {
    for (const p of paths) revalidatePath(p);
  } catch {
    // Tidak dalam request context (script/test standalone) — skip.
  }
}

export async function createBooking(input: unknown) {
  try {
    // 1. Validasi Input
    const parsed = bookingSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: "INVALID_INPUT",
        details: parsed.error.format(),
      };
    }
    const data = parsed.data;

    // 1.5. Verify Turnstile
    const captchaOk = await verifyTurnstile(data.turnstileToken);
    if (!captchaOk) {
      return { ok: false as const, error: "CAPTCHA_GAGAL" };
    }

    // 2. Maintenance Mode
    const maintenanceSetting = await prisma.systemSetting.findUnique({
      where: { key: "maintenance_mode" },
    });
    if (maintenanceSetting?.value === true) {
      return { ok: false as const, error: "MAINTENANCE_MODE" };
    }

    // 3. Blacklist & Pending
    const existingCustomer = await prisma.customer.findUnique({
      where: { noHp: data.noHp },
    });

    if (existingCustomer?.isBlacklisted) {
      return { ok: false as const, error: "TIDAK_DAPAT_DIPROSES" };
    }

    if (existingCustomer) {
      const activePendingCount = await prisma.booking.count({
        where: {
          customerId: existingCustomer.id,
          status: "PENDING",
          createdAt: { gt: new Date(Date.now() - 2 * 60 * 60 * 1000) },
        },
      });

      if (activePendingCount >= 1) {
        return { ok: false as const, error: "TERLALU_BANYAK_PENDING" };
      }
    }

    // 4. Unit + Policy
    const unit = await prisma.unit.findUnique({ where: { id: data.unitId } });
    if (!unit || unit.deletedAt || unit.status === "MAINTENANCE") {
      return { ok: false as const, error: "UNIT_TIDAK_TERSEDIA" };
    }

    const policy = await resolvePolicy({ id: unit.id, tipe: unit.tipe });
    const mulaiDate = new Date(data.mulai);
    const selesaiDate = new Date(data.selesai);

    // 5. Validasi Jadwal
    const validasi = validateBookingWindow(mulaiDate, selesaiDate, policy);
    if (!validasi.ok) {
      return {
        ok: false as const,
        error: "JADWAL_TIDAK_VALID",
        message: validasi.errors[0],
      };
    }

    // 6. Hitung Harga
    const hargaResult = hitungHarga(mulaiDate, selesaiDate, policy, {
      biayaLuarJam: validasi.biayaLuarJam,
    });

    // 7. Buffer
    const bufferJam = data.denganAntarJemput ? policy.bufferAntarJemput : policy.bufferJam;
    const bufferSampai = new Date(selesaiDate.getTime() + bufferJam * 3600 * 1000);

    // 8. Pre-check Bentrok
    const cek = await cekBentrok(unit.id, mulaiDate, bufferSampai);
    if (cek.bentrok) {
      return {
        ok: false as const,
        error: "SLOT_BENTROK",
        reason: cek.alasan,
      };
    }

    // 9. DP
    const dpSetting = await prisma.systemSetting.findUnique({
      where: { key: "dp_persen" },
    });
    const dpPersen = typeof dpSetting?.value === "number" ? dpSetting.value : 30;
    const dpNominal = Math.ceil((hargaResult.total * dpPersen) / 100);

    // 9.5. Idempotency
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
    const existingPending = await prisma.booking.findFirst({
      where: {
        unitId: unit.id,
        customer: { noHp: data.noHp },
        mulai: mulaiDate,
        selesai: selesaiDate,
        status: "PENDING",
        createdAt: { gte: twoMinutesAgo },
      },
    });

    if (existingPending) {
      return { ok: true as const, kode: existingPending.kodeBooking };
    }

    // 10. Simpan ke Database (retry loop)
    let attempts = 0;
    const maxRetries = 5;

    while (attempts < maxRetries) {
      try {
        const kodeBooking = generateKode();

        const booking = await prisma.$transaction(
          async (tx) => {
            const customer = await tx.customer.upsert({
              where: { noHp: data.noHp },
              update: {
                nama: data.nama,
                email: data.email || null,
                ktpUrl: data.ktpFileKey,
                simUrl: data.simFileKey,
              },
              create: {
                nama: data.nama,
                noHp: data.noHp,
                email: data.email || null,
                ktpUrl: data.ktpFileKey,
                simUrl: data.simFileKey,
              },
            });

            const newBooking = await tx.booking.create({
              data: {
                kodeBooking,
                unitId: unit.id,
                customerId: customer.id,
                mulai: mulaiDate,
                selesai: selesaiDate,
                bufferSampai,
                denganAntarJemput: data.denganAntarJemput,
                policyVersionId: policy.id,
                policySnapshot: toSnapshot(policy) as unknown as Prisma.InputJsonValue,
                hargaDasar: hargaResult.hargaDasar,
                diskon: hargaResult.diskon,
                totalHarga: hargaResult.total,
                status: "PENDING",
                dpNominal,
                depositNominal: policy.depositNominal,
              },
            });

            await writeAudit(tx, {
              actorType: "CUSTOMER",
              actorId: customer.id,
              action: "booking.create",
              entityId: newBooking.id,
              after: { kodeBooking: newBooking.kodeBooking, status: "PENDING" },
            });

            return newBooking;
          },
          {
            // ⚡ FIX: naikkan maxWait & timeout
            // Default: maxWait=2000ms, timeout=5000ms.
            // Dengan 20 request paralel, pool koneksi dev (~5-10) bisa antri
            // sampai >2 detik → P2028. Naikkan agar tahan stress test.
            maxWait: 10000, // 10s untuk acquire connection
            timeout: 20000, // 20s untuk transaksi selesai
          }
        );

        safeRevalidate(["/admin/timeline", "/admin/dashboard"]);
        return { ok: true as const, kode: booking.kodeBooking };
      } catch (error) {
        const errorCode = (error as { code?: string })?.code;

        // Unique violation kodeBooking → retry
        if (isUniqueViolation(error) && uniqueViolationField(error)?.includes("kodeBooking")) {
          attempts++;
          console.warn(`[BKG-006] Kode booking bentrok. Retry (${attempts}/${maxRetries})...`);
          continue;
        }

        // ⚡ FIX: P2028 (transaction pool timeout) → retry dengan backoff
        if (errorCode === "P2028" && attempts < maxRetries) {
          attempts++;
          console.warn(`[BKG-011] Pool timeout (P2028). Retry ${attempts}/${maxRetries}...`);
          await new Promise((r) => setTimeout(r, 300 * attempts));
          continue;
        }

        // Exclusion violation (23P01) → SLOT_BENTROK
        if (isExclusionViolation(error)) {
          return { ok: false as const, error: "SLOT_BENTROK" };
        }

        // ⚡ FIX: P2028 setelah retry habis → SLOT_BENTROK
        // (kontensi tinggi — pesan yang tepat untuk user)
        if (errorCode === "P2028") {
          return { ok: false as const, error: "SLOT_BENTROK" };
        }

        console.error("Create Booking Error:", error);
        throw error;
      }
    }

    return {
      ok: false as const,
      error: "SISTEM_ERROR",
      message: "Gagal membuat kode unik setelah 5 percobaan.",
    };
  } catch (error) {
    if (isExclusionViolation(error)) {
      return { ok: false as const, error: "SLOT_BENTROK" };
    }
    // ⚡ FIX: P2028 yang lolos dari inner catch → SLOT_BENTROK
    const errorCode = (error as { code?: string })?.code;
    if (errorCode === "P2028") {
      return { ok: false as const, error: "SLOT_BENTROK" };
    }
    console.error("Create Booking Error:", error);
    return { ok: false as const, error: "SISTEM_ERROR" };
  }
}

export async function lookupBooking(
  input: unknown
): Promise<{ ok: true; data: BookingLookupResult } | { ok: false; error: string }> {
  const parsed = cekBookingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  let ip = "unknown";
  try {
    const h = await headers();
    ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  } catch {
    // Tidak dalam request context (mis. unit test / CLI script)
  }

  const rl = await rateLimit(`cek-booking:${ip}`, {
    limit: 10,
    windowSec: 15 * 60,
  });
  if (!rl.ok) {
    return { ok: false, error: "TERLALU_BANYAK_PERCOBAAN" };
  }

  const booking = await prisma.booking.findFirst({
    where: {
      kodeBooking: parsed.data.kodeBooking,
      customer: { noHp: parsed.data.noHp },
    },
    select: {
      kodeBooking: true,
      status: true,
      mulai: true,
      selesai: true,
      totalHarga: true,
      dpNominal: true,
      depositNominal: true,
      unit: {
        select: {
          tipe: true,
          platNomor: true,
        },
      },
    },
  });

  if (!booking) {
    return { ok: false, error: "BOOKING_TIDAK_DITEMUKAN" };
  }

  return {
    ok: true,
    data: {
      kodeBooking: booking.kodeBooking,
      status: booking.status,
      mulai: booking.mulai.toISOString(),
      selesai: booking.selesai.toISOString(),
      totalHarga: booking.totalHarga,
      dpNominal: booking.dpNominal ?? 0,
      depositNominal: booking.depositNominal ?? 0,
      unit: booking.unit,
    },
  };
}
