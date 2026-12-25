import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  console.log("🧹 Membersihkan data stress test...\n");

  // 1. Cari customer stress tester
  const customers = await prisma.customer.findMany({
    where: { email: { contains: "@stress.local" } },
    select: { id: true, nama: true, noHp: true },
  });

  const ids = customers.map((c) => c.id);
  console.log(`   Ditemukan ${ids.length} customer stress tester`);

  if (ids.length > 0) {
    // 2. Hapus booking terkait customer stress
    const deletedBookings = await prisma.booking.deleteMany({
      where: { customerId: { in: ids } },
    });
    console.log(`   ✅ ${deletedBookings.count} booking dihapus`);

    // 3. Hapus AuditLog terkait booking yang dihapus
    //    (best-effort — kalau ada FK constraint yang blokir, ini akan error)
    const deletedAudits = await prisma.auditLog.deleteMany({
      where: {
        actorType: "CUSTOMER",
        actorId: { in: ids },
      },
    });
    console.log(`   ✅ ${deletedAudits.count} AuditLog dihapus`);

    // 4. Hapus customer
    const deletedCustomers = await prisma.customer.deleteMany({
      where: { id: { in: ids } },
    });
    console.log(`   ✅ ${deletedCustomers.count} customer dihapus`);
  }

  // 5. Bersihkan booking stress yang mungkin tertinggal dengan kodeBooking RMJ-*
  //    TAPI jangan hapus booking real user — hanya yang customer sudah dihapus
  //    (jadi tidak perlu langkah tambahan di sini)

  console.log("\n🎉 Cleanup selesai. Database bersih kembali.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error("❌ Cleanup error:", e);
  process.exit(1);
});
