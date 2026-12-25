import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  // 1. Ambil Unit dan Policy (wajib ada dari seed)
  const unit = await prisma.unit.findFirst();
  const policy = await prisma.policy.findFirst();

  if (!unit || !policy) {
    console.error("❌ Pastikan data Unit dan Policy sudah ada (jalankan `pnpm db:seed`).");
    process.exit(1);
  }

  // 2. Cari Customer, kalau tidak ada, buat baru otomatis
  let customer = await prisma.customer.findFirst();
  if (!customer) {
    console.log("ℹ️ Customer belum ada, membuat Customer dummy...");
    customer = await prisma.customer.create({
      data: {
        nama: "Budi Test",
        noHp: "081234567899",
      },
    });
  }

  // 3. Buat Booking untuk unit tersebut
  const booking = await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-TEST-" + Math.floor(Math.random() * 1000),
      unitId: unit.id,
      customerId: customer.id,
      mulai: new Date("2026-12-10T08:00:00Z"),
      selesai: new Date("2026-12-12T08:00:00Z"),
      bufferSampai: new Date("2026-12-12T10:00:00Z"),
      policyVersionId: policy.id,
      policySnapshot: {},
      hargaDasar: 100000,
      totalHarga: 100000,
      status: "CONFIRMED",
    },
  });

  console.log(
    `✅ Booking tes berhasil dibuat: ${booking.kodeBooking} untuk unit ${unit.platNomor}`
  );
  await prisma.$disconnect();
}

main();
