import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  console.log("🧹 Membersihkan data load-test...");

  const customers = await prisma.customer.findMany({
    where: { nama: { startsWith: "LOADTEST" } },
    select: { id: true },
  });
  const ids = customers.map((c) => c.id);

  if (ids.length > 0) {
    const delBookings = await prisma.booking.deleteMany({
      where: { customerId: { in: ids } },
    });
    console.log(`   ✅ ${delBookings.count} booking dihapus`);

    const delCustomers = await prisma.customer.deleteMany({
      where: { id: { in: ids } },
    });
    console.log(`   ✅ ${delCustomers.count} customer dihapus`);
  }

  const delUnits = await prisma.unit.deleteMany({
    where: { slug: { startsWith: "loadtest-" } },
  });
  console.log(`   ✅ ${delUnits.count} unit dihapus`);

  const delBlackouts = await prisma.blackout.deleteMany({
    where: { alasan: "LOADTEST Blackout" },
  });
  console.log(`   ✅ ${delBlackouts.count} blackout dihapus`);

  console.log("🎉 Selesai. Database bersih kembali.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
