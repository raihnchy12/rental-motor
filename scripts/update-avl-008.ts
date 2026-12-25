import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  const booking = await prisma.booking.findFirst({
    where: { kodeBooking: "RMJ-AVL008" },
  });

  if (!booking) {
    console.error(
      "❌ Booking RMJ-AVL008 tidak ditemukan. Pastikan Anda sudah menjalankan script test-avl-008.ts sebelumnya."
    );
    process.exit(1);
  }

  // Update: pakai antar-jemput (buffer jadi 3 jam) & recalculate bufferSampai
  const newBufferSampai = new Date(booking.selesai.getTime() + 3 * 3600 * 1000);

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      bufferSampai: newBufferSampai,
      denganAntarJemput: true,
    },
  });

  console.log(`✅ Booking A di-update ke antar-jemput.`);
  console.log(`   Selesai       : 14:00 WIB`);
  console.log(`   BufferSampai  : 17:00 WIB (buffer 3 jam)`);

  await prisma.$disconnect();
}

main();
