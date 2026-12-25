import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  // 1. Buat Unit Dummy
  const unit = await prisma.unit.create({
    data: {
      platNomor: `AB ${Math.floor(1000 + Math.random() * 9000)} TEST`,
      tipe: "Motor Test",
      slug: `motor-test-${Date.now()}`,
      status: "READY",
    },
  });
  console.log(`✅ Unit dibuat: ${unit.platNomor} (ID: ${unit.id})`);

  // 2. Ambil data untuk relasi
  const customer = await prisma.customer.findFirst();
  const policy = await prisma.policy.findFirst();

  if (!customer || !policy) {
    console.error("❌ Butuh data Customer dan Policy.");
    process.exit(1);
  }

  // 3. Buat Booking dengan status COMPLETED
  await prisma.booking.create({
    data: {
      kodeBooking: "RMJ-HIST-01",
      unitId: unit.id,
      customerId: customer.id,
      mulai: new Date("2025-01-01T08:00:00Z"),
      selesai: new Date("2025-01-02T08:00:00Z"),
      bufferSampai: new Date("2025-01-02T10:00:00Z"),
      policyVersionId: policy.id,
      policySnapshot: {},
      hargaDasar: 100000,
      totalHarga: 100000,
      status: "COMPLETED",
    },
  });
  console.log(`✅ Booking COMPLETED dibuat untuk unit ${unit.platNomor}`);

  // 4. Soft Delete Unit tersebut
  await prisma.unit.update({
    where: { id: unit.id },
    data: { deletedAt: new Date() },
  });
  console.log(`✅ Unit ${unit.platNomor} berhasil di-soft-delete.`);

  await prisma.$disconnect();
}

main();
