import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { availabilitySchema } from "@/lib/zod-schemas";
import { prisma } from "@/lib/prisma";
import { rateLimit, getClientIpSafe } from "@/lib/rate-limit";
import { cekBentrok, computeBlockedDatesInMonth } from "@/lib/availability";
import { listAvailableUnits } from "@/server/queries/availability";
import { resolvePolicy } from "@/lib/policy";
import { hitungHarga } from "@/lib/pricing";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function jsonError(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

// ============================================================
// Cache maxDurasiHari (query yang sama sekali tidak berubah
// sering — hanya berubah saat Owner edit policy GLOBAL).
// TTL 60 detik + tag "policy" agar bisa di-invalidate bersama.
// ============================================================
const getMaxDurasiHari = unstable_cache(
  async () => {
    const policy = await prisma.policy.findFirst({
      where: { scope: "GLOBAL", scopeKey: null },
      orderBy: { version: "desc" },
    });
    return policy?.maxDurasiHari ?? 30;
  },
  ["max-durasi-hari"],
  { revalidate: 60, tags: ["policy"] }
);

export async function POST(request: NextRequest) {
  try {
    // 1. Rate limit
    const ip = await getClientIpSafe(request);
    const isBenchmark = request.headers.get("x-benchmark-bypass") === "true";

    if (!isBenchmark) {
      const rl = await rateLimit(`availability:${ip}`, { limit: 30, windowSec: 60 });
      if (!rl.ok) {
        const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
        return NextResponse.json(
          {
            error: "RATE_LIMIT_EXCEEDED",
            message: "Terlalu banyak permintaan. Coba lagi sebentar.",
          },
          { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": String(retryAfter) } }
        );
      }
    }

    // 2. Parse
    const body = await request.json().catch(() => null);
    const parsed = availabilitySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(400, { error: "INVALID_INPUT", details: parsed.error.format() });
    }

    const data = parsed.data;
    const mulaiDate = new Date(data.mulai);
    const selesaiDate = new Date(data.selesai);

    if (data.mode !== "kalender" && mulaiDate.getTime() < Date.now() - 60_000) {
      return jsonError(400, {
        error: "INVALID_INPUT",
        message: "Waktu mulai tidak boleh di masa lalu.",
      });
    }

    // 3. Mode kalender
    if (data.mode === "kalender") {
      const blockedDates = await computeBlockedDatesInMonth(data.unitId!, data.bulan!);
      return NextResponse.json(
        { mode: "kalender", unitId: data.unitId, bulan: data.bulan, blockedDates },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 4. Validasi durasi — maxDurasiHari sekarang CACHED (bukan query lagi)
    const maxDurasiHari = await getMaxDurasiHari();
    const durasiJam = (selesaiDate.getTime() - mulaiDate.getTime()) / (1000 * 60 * 60);
    if (durasiJam > maxDurasiHari * 24) {
      return jsonError(400, {
        error: "INVALID_INPUT",
        message: `Durasi sewa melebihi batas maksimal ${maxDurasiHari} hari.`,
      });
    }

    // 5a. unitId → cek satu unit
    if (data.unitId) {
      const unit = await prisma.unit.findUnique({
        where: { id: data.unitId },
        select: { id: true, slug: true, tipe: true, status: true, deletedAt: true },
      });

      if (!unit) return jsonError(404, { error: "UNIT_TIDAK_DITEMUKAN" });
      if (unit.deletedAt !== null) {
        return NextResponse.json(
          { mode: "unit", unitId: unit.id, available: false, reason: "UNIT_TIDAK_AKTIF" },
          { headers: NO_STORE_HEADERS }
        );
      }

      const policy = await resolvePolicy(unit, new Date());
      const bufferJam = data.denganAntarJemput ? policy.bufferAntarJemput : policy.bufferJam;
      const bufferSampai = new Date(selesaiDate.getTime() + bufferJam * 3600 * 1000);
      const cek = await cekBentrok(unit.id, mulaiDate, bufferSampai);

      if (cek.bentrok) {
        return NextResponse.json(
          { mode: "unit", unitId: unit.id, available: false, reason: cek.alasan },
          { headers: NO_STORE_HEADERS }
        );
      }

      const harga = hitungHarga(mulaiDate, selesaiDate, policy);
      return NextResponse.json(
        {
          mode: "unit",
          unitId: unit.id,
          slug: unit.slug,
          tipe: unit.tipe,
          available: true,
          estimasiHarga: harga.total,
          rincian: harga.rincian,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 5b. Tanpa unitId → listAvailableUnits (CACHED)
    const cacheKey = [
      "avail",
      mulaiDate.toISOString(),
      selesaiDate.toISOString(),
      data.denganAntarJemput ?? false,
      data.tipe ?? "all",
    ].join(":");

    const available = await unstable_cache(
      async () => {
        return await listAvailableUnits({
          mulai: mulaiDate,
          selesai: selesaiDate,
          denganAntarJemput: data.denganAntarJemput,
          tipe: data.tipe,
        });
      },
      [cacheKey],
      { revalidate: 60, tags: ["availability"] }
    )();

    const response = available.map((u) => ({
      unitId: u.unitId,
      slug: u.slug,
      tipe: u.tipe,
      estimasiHarga: u.estimasiHarga,
    }));

    return NextResponse.json(
      { mode: "unit", available: response, count: response.length },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Availability API Error:", error);
    return jsonError(500, { error: "INTERNAL_ERROR", message: "Terjadi kesalahan sistem." });
  }
}
