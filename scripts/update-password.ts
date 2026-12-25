import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import bcrypt from "bcryptjs";

async function main() {
  const email = process.argv[2];
  const newPassword = process.argv[3];

  if (!email || !newPassword) {
    console.error("❌ Penggunaan: pnpm tsx scripts/update-password.ts <email> <password>");
    console.error(
      "   Contoh: pnpm tsx scripts/update-password.ts owner@example.com PasswordBaru123!"
    );
    process.exit(1);
  }

  if (newPassword.length < 8) {
    console.error("❌ Password minimal 8 karakter.");
    process.exit(1);
  }

  const { prisma } = await import("../src/lib/prisma");

  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
  });

  if (!user) {
    console.error(`❌ User "${email}" tidak ditemukan.`);
    await prisma.$disconnect();
    process.exit(1);
  }

  const hash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: hash },
  });

  console.log(`✅ Password ${email} berhasil diganti menjadi: ${newPassword}`);
  console.log(`   (Jangan lupa catat password barunya!)`);

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
