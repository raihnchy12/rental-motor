import { config } from "dotenv";
config({ path: ".env.local" });

import type { Prisma } from "@prisma/client";

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const { parseWIBToUTC } = await import("../src/lib/utils");

  const unit = await prisma.unit.findFirst({ where: { deletedAt: null } });
  const policy = await prisma.policy.findFirst({ orderBy: { version: "desc" } });
  const customer = await prisma.customer.findFirst();

  if (!unit || !policy || !customer) {
    console.error("❌ Butuh data Unit, Policy, dan Customer.");
    process.exit(1);
  }

  // SKENARIO: 23:00 WIB (15 Des) s/d 02:00 WIB (16 Des)
  // Di WIB, ini melewati tengah malam.
  // Di UTC, ini akan menjadi jam 16:00 (15 Des) s/d 19:00 (15 Des).
  const mulaiWIB = "2026-12-15T23:00";
  const selesaiWIB = "2026-12-16T02:00";

  const mulaiUTC = parseWIBToUTC(mulaiWIB);
  const selesaiUTC = parseWIBToUTC(selesaiWIB);
  const bufferSampaiUTC = new Date(selesaiUTC.getTime() + policy.bufferJam * 3600 * 1000);

  console.log("\n=== DATA INPUT (WIB) ===");
  console.log(`Mulai    : ${mulaiWIB} (WIB)`);
  console.log(`Selesai  : ${selesaiWIB} (WIB)`);

  console.log("\n=== HASIL KONVERSI (UTC untuk Database) ===");
  console.log(`Mulai    : ${mulaiUTC.toISOString()}`);
  console.log(`Selesai  : ${selesaiUTC.toISOString()}`);
  console.log(`Buffer   : ${bufferSampaiUTC.toISOString()}`);

  // Simpan ke DB (tanpa assignment untuk menghindari unused var)
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-AVL009",
      unitId: unit.id,
      customerId: customer.id,
      mulai: mulaiUTC,
      selesai: selesaiUTC,
      bufferSampai: bufferSampaiUTC,
      policyVersionId: policy.id,
      // Cast aman: Policy -> unknown -> Prisma.InputJsonValue
      policySnapshot: policy as unknown as Prisma.InputJsonValue,
      hargaDasar: 150000,
      totalHarga: 150000,
      status: "CONFIRMED",
    },
  });

  console.log("\n✅ Booking RMJ-AVL009 berhasil dibuat di database.");
  console.log("👉 Sekarang cek Prisma Studio untuk memverifikasi nilai UTC.");
  console.log(`👉 Unit ID: ${unit.id}`);

  await prisma.$disconnect();
}

main();
