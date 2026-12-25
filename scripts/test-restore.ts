import { config } from "dotenv";
config({ path: ".env.local" });
async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const unit = await prisma.unit.findFirst({ where: { deletedAt: { not: null } } });
  if (!unit) {
    console.log("Tidak ada unit terhapus.");
    process.exit(1);
  }
  await prisma.unit.update({
    where: { id: unit.id },
    data: { deletedAt: null },
  });
  console.log(`✅ Unit ${unit.platNomor} berhasil direstore!`);
  await prisma.$disconnect();
}
main();
