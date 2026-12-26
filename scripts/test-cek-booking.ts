import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { lookupBooking } from "@/server/actions/booking";

async function main() {
  const sample = await prisma.booking.findFirst({
    orderBy: { createdAt: "desc" },
    select: {
      kodeBooking: true,
      customer: { select: { noHp: true } },
    },
  });

  if (!sample) {
    console.log("Tidak ada data booking di database untuk diuji.");
    return;
  }

  const validKode = sample.kodeBooking;
  const validHp = sample.customer.noHp;
  const plus62Hp = validHp.startsWith("0") ? `+62${validHp.slice(1)}` : validHp;

  console.log("1. Valid:", await lookupBooking({ kodeBooking: validKode, noHp: validHp }));
  console.log(
    "2. HP salah:",
    await lookupBooking({ kodeBooking: validKode, noHp: "081299998888" })
  );
  console.log("3. Kode salah:", await lookupBooking({ kodeBooking: "RMJ-ZZZZZZ", noHp: validHp }));
  console.log(
    "4. Normalisasi lowercase:",
    await lookupBooking({ kodeBooking: ` ${validKode.toLowerCase()} `, noHp: validHp })
  );
  console.log(
    "5. Normalisasi +62:",
    await lookupBooking({ kodeBooking: validKode, noHp: plus62Hp })
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
