import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { randomUUID } from "node:crypto";

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const { createBooking } = await import("../src/server/actions/booking");
  const { parseWIBToUTC } = await import("../src/lib/utils");

  console.log("🔍 Persiapan stress test...");

  // 1. Ambil unit READY (yang bukan MAINTENANCE, bukan deleted)
  const unit = await prisma.unit.findFirst({
    where: { deletedAt: null, status: "READY" },
    select: { id: true, platNomor: true, tipe: true },
  });
  if (!unit) {
    console.error("❌ Tidak ada unit READY. Jalankan `pnpm db:seed` dulu.");
    process.exit(1);
  }
  console.log(`   Unit: ${unit.platNomor} (${unit.tipe}) - ${unit.id}`);

  // 2. Cek policy GLOBAL ada
  const policy = await prisma.policy.findFirst({
    where: { scope: "GLOBAL", scopeKey: null },
    orderBy: { version: "desc" },
  });
  if (!policy) {
    console.error("❌ Policy GLOBAL tidak ada.");
    process.exit(1);
  }

  // 3. Tentukan slot uji (7 hari dari sekarang, 08:00–12:00 WIB)
  //    Gunakan tanggal yang jauh dari booking sebelumnya, biar yakin kosong
  const slotDate = new Date();
  slotDate.setDate(slotDate.getDate() + 14); // 14 hari dari sekarang
  const dateStr = slotDate.toISOString().split("T")[0];

  const mulai = parseWIBToUTC(`${dateStr}T08:00`);
  const selesai = parseWIBToUTC(`${dateStr}T12:00`);

  console.log(`   Slot uji: ${dateStr} 08:00–12:00 WIB`);

  // 4. Cek slot ini benar-benar kosong dulu (sanity check)
  const existing = await prisma.booking.count({
    where: {
      unitId: unit.id,
      mulai: { gte: mulai, lt: selesai },
    },
  });
  if (existing > 0) {
    console.error(`❌ Slot ${dateStr} sudah ada ${existing} booking. Pilih tanggal lain.`);
    process.exit(1);
  }

  // 5. Fire 20 request paralel
  console.log("\n🚀 Menembak 20 createBooking PARALEL ke slot yang sama...\n");
  const PARALLEL = 20;
  const promises = Array.from({ length: PARALLEL }, (_, idx) => {
    const noHp = `08111000${String(idx + 1).padStart(4, "0")}`;
    return createBooking({
      unitId: unit.id,
      nama: `Stress Tester ${idx + 1}`,
      noHp,
      email: `tester${idx + 1}@stress.local`,
      mulai: mulai.toISOString(),
      selesai: selesai.toISOString(),
      denganAntarJemput: false,
      ktpFileKey: "stress/ktp.jpg",
      simFileKey: "stress/sim.jpg",
      setujuSK: true,
      turnstileToken: "dummy-stress-token",
      idempotencyKey: randomUUID(),
    });
  });

  const results = await Promise.allSettled(promises);

  // 6. Analisis hasil
  const ok = results.filter((r) => r.status === "fulfilled" && r.value.ok);
  const slotBentrok = results.filter(
    (r) =>
      r.status === "fulfilled" &&
      !r.value.ok &&
      "error" in r.value &&
      r.value.error === "SLOT_BENTROK"
  );
  const other = results.filter(
    (r) =>
      r.status === "rejected" ||
      (r.status === "fulfilled" &&
        !r.value.ok &&
        "error" in r.value &&
        r.value.error !== "SLOT_BENTROK")
  );

  console.log("═══════════════════════════════════════════");
  console.log(`Total request            : ${PARALLEL}`);
  console.log(`✅ Sukses (booking dibuat): ${ok.length}`);
  console.log(`⚠️  SLOT_BENTROK           : ${slotBentrok.length}`);
  console.log(`❌ Rejected / error lain   : ${other.length}`);
  console.log("═══════════════════════════════════════════\n");

  if (other.length > 0) {
    console.log("Detail error lain:");
    other.forEach((r, i) => {
      console.log(`  #${i + 1}:`, r.status === "rejected" ? r.reason : r.value);
    });
  }

  // 7. Cek DB — harusnya tepat 1 booking
  const dbCount = await prisma.booking.count({
    where: {
      unitId: unit.id,
      mulai: { gte: mulai, lt: selesai },
    },
  });
  console.log(`\n🔍 Verifikasi DB: booking di slot ini = ${dbCount}`);

  // 8. Kesimpulan
  console.log("\n═══════════════════════════════════════════");
  const lulus = ok.length === 1 && slotBentrok.length === PARALLEL - 1 && dbCount === 1;
  console.log(
    lulus ? "✅ LULUS: Tepat 1 booking, sisanya SLOT_BENTROK, DB=1" : "❌ GAGAL: Cek detail di atas"
  );
  console.log("═══════════════════════════════════════════\n");

  await prisma.$disconnect();
  process.exit(lulus ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
