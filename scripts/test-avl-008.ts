import { config } from "dotenv";
config({ path: ".env.local" });

import type { Prisma } from "@prisma/client";

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const { parseWIBToUTC } = await import("../src/lib/utils");

  // 1. Ambil unit dan policy
  const unit = await prisma.unit.findFirst({ where: { deletedAt: null } });
  const policy = await prisma.policy.findFirst({ orderBy: { version: "desc" } });

  if (!unit || !policy) {
    console.error("❌ Pastikan data Unit dan Policy sudah ada (jalankan `pnpm db:seed`).");
    process.exit(1);
  }

  // 2. Siapkan Customer
  let customer = await prisma.customer.findFirst();
  if (!customer) {
    customer = await prisma.customer.create({
      data: { nama: "Budi Verifikasi", noHp: "081200008888" },
    });
  }

  // 3. Tentukan waktu besok jam 10:00 - 14:00 WIB
  const besok = new Date();
  besok.setDate(besok.getDate() + 1);
  const dateStr = besok.toISOString().split("T")[0];

  const mulai = parseWIBToUTC(`${dateStr}T10:00`);
  const selesai = parseWIBToUTC(`${dateStr}T14:00`);
  const bufferSampai = new Date(selesai.getTime() + policy.bufferJam * 3600 * 1000);

  // 4. Buat Booking (tidak perlu assignment karena hanya efek samping)
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-AVL008",
      unitId: unit.id,
      customerId: customer.id,
      mulai,
      selesai,
      bufferSampai,
      policyVersionId: policy.id,
      // Cast aman: Policy -> unknown -> Prisma.InputJsonValue
      policySnapshot: policy as unknown as Prisma.InputJsonValue,
      hargaDasar: 100000,
      totalHarga: 100000,
      status: "CONFIRMED",
    },
  });

  console.log(`✅ Booking berhasil dibuat untuk besok.`);
  console.log(`   Tanggal : ${dateStr}`);
  console.log(`   Waktu   : 10:00 - 14:00 WIB`);
  console.log(`   Unit ID : ${unit.id}`);
  console.log(`   Plat    : ${unit.platNomor}`);
  console.log(`\n👉 Silakan gunakan ID Unit di atas untuk tes API.`);

  await prisma.$disconnect();
}

main();
