import { config } from "dotenv";
config({ path: ".env.local" }); // Baca env paling awal

import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

async function main() {
  const args = process.argv.slice(2);
  let email = "";
  let nama = "";
  let role = "STAFF"; // Default role

  // Parse arguments
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--email") email = args[i + 1] || "";
    if (args[i] === "--nama") nama = args[i + 1] || "";
    if (args[i] === "--role") role = args[i + 1]?.toUpperCase() || "STAFF";
  }

  if (!email || !nama) {
    console.error("❌ Error: --email dan --nama wajib diisi.");
    console.log(
      "Contoh: pnpm tsx scripts/create-user.ts --email admin@rental.com --nama 'Admin Satu' --role OWNER"
    );
    process.exit(1);
  }

  if (role !== "OWNER" && role !== "STAFF") {
    console.error("❌ Error: --role harus OWNER atau STAFF");
    process.exit(1);
  }

  // Ambil password dari env (PASSWORD=...) atau prompt interaktif
  let password = process.env.PASSWORD || "";
  if (!password) {
    const rl = createInterface({ input, output });
    password = await rl.question("Masukkan password (min 12 karakter): ");
    rl.close();
  }

  if (password.length < 12) {
    console.error("❌ Error: Password minimal 12 karakter.");
    process.exit(1);
  }

  // 🔥 GUNAKAN DYNAMIC IMPORT AGAR ENV SUDAH TERBACA
  const { prisma } = await import("../src/lib/prisma");
  const { hashPassword } = await import("../src/lib/password");

  try {
    const passwordHash = await hashPassword(password);

    const user = await prisma.user.upsert({
      where: { email },
      update: {
        nama,
        role,
        passwordHash,
      },
      create: {
        email,
        nama,
        role,
        passwordHash,
      },
    });

    console.log(`✅ User berhasil dibuat/diupdate: ${user.email} (${user.role})`);
  } catch (error) {
    console.error("❌ Gagal membuat user:", error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
