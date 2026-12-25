import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import type { BookingStatus, Prisma } from "@prisma/client";

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  if (process.env.NODE_ENV === "production") {
    console.error("❌ Seed load test tidak boleh dijalankan di production!");
    process.exit(1);
  }

  const dbUrl = process.env.DATABASE_URL || "";
  if (
    !dbUrl.includes("localhost") &&
    !dbUrl.includes("127.0.0.1") &&
    !dbUrl.includes("neon") &&
    !dbUrl.includes("dev")
  ) {
    console.warn("⚠️ DATABASE_URL mungkin bukan dev DB. Lanjut dalam 3 detik...");
    await new Promise((r) => setTimeout(r, 3000));
  }

  console.log("🧹 Membersihkan data load-test lama (jika ada)...");
  const oldCustomers = await prisma.customer.findMany({
    where: { nama: { startsWith: "LOADTEST" } },
    select: { id: true },
  });
  const oldIds = oldCustomers.map((c) => c.id);
  if (oldIds.length > 0) {
    await prisma.booking.deleteMany({ where: { customerId: { in: oldIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: oldIds } } });
  }
  await prisma.unit.deleteMany({ where: { slug: { startsWith: "loadtest-" } } });
  console.log(`   ✅ Selesai (hapus ${oldIds.length} customer + unit loadtest)`);

  const existingPolicy = await prisma.policy.findFirst({
    where: { scope: "GLOBAL", scopeKey: null },
    orderBy: { version: "desc" },
  });
  if (!existingPolicy) {
    console.error("❌ Policy GLOBAL belum ada. Jalankan `pnpm db:seed` dulu.");
    process.exit(1);
  }
  const existingUser = await prisma.user.findFirst({ where: { role: "OWNER" } });
  if (!existingUser) {
    console.error("❌ User OWNER belum ada. Jalankan `pnpm db:seed` dulu.");
    process.exit(1);
  }

  // FIX: Cast ke Prisma.InputJsonValue agar assignable ke BookingCreateManyInput
  const policySnapshot = {
    scope: "GLOBAL",
    scopeKey: null,
    version: existingPolicy.version,
    effectiveFrom: existingPolicy.effectiveFrom.toISOString(),
    createdBy: existingPolicy.createdBy,
    changeReason: existingPolicy.changeReason,
    billingMode: existingPolicy.billingMode,
    hargaPerJam: existingPolicy.hargaPerJam,
    hargaHarian: existingPolicy.hargaHarian,
    minDurasiJam: existingPolicy.minDurasiJam,
    hargaMinimum: existingPolicy.hargaMinimum,
    diskonMingguan: existingPolicy.diskonMingguan,
    diskonBulanan: existingPolicy.diskonBulanan,
    bufferJam: existingPolicy.bufferJam,
    bufferAntarJemput: existingPolicy.bufferAntarJemput,
    dendaTier: existingPolicy.dendaTier,
    graceMenit: existingPolicy.graceMenit,
    depositNominal: existingPolicy.depositNominal,
    jamBuka: existingPolicy.jamBuka,
    jamTutup: existingPolicy.jamTutup,
    biayaLuarJam: existingPolicy.biayaLuarJam,
    pendingTimeoutMenit: existingPolicy.pendingTimeoutMenit,
    maxDurasiHari: existingPolicy.maxDurasiHari,
    refundH3Persen: existingPolicy.refundH3Persen,
    refundH1Persen: existingPolicy.refundH1Persen,
    refundNoShowPersen: existingPolicy.refundNoShowPersen,
    snapshotAt: new Date().toISOString(),
  } as unknown as Prisma.InputJsonValue;

  console.log("🏍️ Membuat 50 unit load-test...");
  const tipeOptions = ["Matic 125cc", "Bebek 110cc", "Sport 150cc"];
  const unitIds: string[] = [];
  for (let i = 1; i <= 50; i++) {
    const tipe = tipeOptions[i % 3]!;
    const status = i <= 5 ? "MAINTENANCE" : "READY";
    const unit = await prisma.unit.create({
      data: {
        platNomor: `AB ${1000 + i} LDT`,
        tipe,
        slug: `loadtest-${String(i).padStart(2, "0")}`,
        status,
      },
    });
    unitIds.push(unit.id);
  }
  console.log(`   ✅ ${unitIds.length} unit dibuat (5 MAINTENANCE)`);

  console.log("👥 Membuat 50 customer load-test...");
  const customerIds: string[] = [];
  for (let i = 1; i <= 50; i++) {
    const c = await prisma.customer.create({
      data: {
        nama: `LOADTEST Customer ${String(i).padStart(2, "0")}`,
        noHp: `08999${String(i).padStart(6, "0")}`,
      },
    });
    customerIds.push(c.id);
  }
  console.log(`   ✅ ${customerIds.length} customer dibuat`);

  console.log("⛔ Membuat blackout untuk 3 unit load-test...");
  const now = new Date();
  for (const idx of [48, 49, 50]) {
    const blackoutStart = new Date(now.getTime() + 30 * 86400000);
    const blackoutEnd = new Date(blackoutStart.getTime() + 3 * 86400000);
    await prisma.blackout.create({
      data: {
        unitId: unitIds[idx - 1]!,
        mulai: blackoutStart,
        selesai: blackoutEnd,
        alasan: "LOADTEST Blackout",
      },
    });
  }
  console.log("   ✅ 3 blackout dibuat");

  console.log("📅 Membuat booking load-test (12 bulan window, target 4000)...");
  const windowStart = new Date(now.getTime() - 6 * 30 * 86400000);
  const windowEnd = new Date(now.getTime() + 6 * 30 * 86400000);
  const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  function base32(num: number, len: number): string {
    let s = "";
    for (let i = 0; i < len; i++) {
      s = ALPHABET[num % 32]! + s;
      num = Math.floor(num / 32);
    }
    return s;
  }

  // FIX: Ganti `any[]` dengan Prisma.BookingCreateManyInput[]
  const bookingData: Prisma.BookingCreateManyInput[] = [];
  let counter = 100000;
  const TARGET = 4000;
  const bookableUnits = unitIds.slice(0, 45);

  for (const unitId of bookableUnits) {
    let cursor = windowStart.getTime();
    let count = 0;
    const targetPerUnit = Math.ceil(TARGET / bookableUnits.length);

    while (cursor < windowEnd.getTime() && count < targetPerUnit) {
      const gap = Math.floor(Math.random() * 22 * 3600 * 1000) + 2 * 3600 * 1000;
      const startMs = cursor + gap;
      const duration = (Math.floor(Math.random() * 2) + 1) * 86400000;
      const endMs = startMs + duration;
      const bufferEndMs = endMs + 2 * 3600 * 1000;

      if (bufferEndMs > windowEnd.getTime()) break;

      const mulai = new Date(startMs);
      const selesai = new Date(endMs);
      const bufferSampai = new Date(bufferEndMs);
      const nowMs = now.getTime();

      // FIX: Type status sebagai BookingStatus
      let status: BookingStatus;
      if (endMs < nowMs) status = Math.random() > 0.05 ? "COMPLETED" : "CANCELLED";
      else if (startMs < nowMs && endMs > nowMs) status = "ACTIVE";
      else status = Math.random() > 0.15 ? "CONFIRMED" : "PENDING";

      const customerId = customerIds[count % customerIds.length]!;

      bookingData.push({
        kodeBooking: `RMJ-${base32(counter++, 6)}`,
        unitId,
        customerId,
        mulai,
        selesai,
        bufferSampai,
        status,
        hargaDasar: 150000,
        diskon: 0,
        totalHarga: 150000,
        dpNominal: 45000,
        depositNominal: 200000,
        policyVersionId: existingPolicy.id,
        policySnapshot,
      });

      cursor = bufferEndMs;
      count++;
    }
  }

  console.log(`   Total booking yang akan dibuat: ${bookingData.length}`);

  const BATCH = 500;
  let inserted = 0;
  for (let i = 0; i < bookingData.length; i += BATCH) {
    const batch = bookingData.slice(i, i + BATCH);
    await prisma.booking.createMany({ data: batch, skipDuplicates: true });
    inserted += batch.length;
    console.log(`   Progress: ${inserted}/${bookingData.length}`);
  }

  console.log(`🎉 Selesai! Total booking dibuat: ${inserted}`);
  console.log("   Jalankan `pnpm tsx scripts/explain-queries.ts` untuk analisis query.");
  console.log("   Jalankan `pnpm tsx scripts/clean-load.ts` untuk menghapus semua data load test.");

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
