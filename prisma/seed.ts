import { config } from "dotenv";
config({ path: ".env.local" });

import bcrypt from "bcryptjs";

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  console.log("🌱 Memulai seeding database...");

  // 1. Seed User OWNER
  const email = process.env.SEED_OWNER_EMAIL || "owner@rentalmotor.com";
  const nama = process.env.SEED_OWNER_NAME || "Owner Rental Motor";
  const password = process.env.SEED_OWNER_PASSWORD || "Admin123!Secure";

  console.log(`👤 Menyimpan user owner: ${email}`);
  const passwordHash = await bcrypt.hash(password, 12);

  const owner = await prisma.user.upsert({
    where: { email },
    update: {
      nama,
      role: "OWNER",
    },
    create: {
      email,
      nama,
      passwordHash,
      role: "OWNER",
    },
  });

  console.log(`✅ User owner tersimpan: ${owner.id} (${owner.email})`);

  // 2. Seed Policy GLOBAL version 1
  // Karena scopeKey bernilai null, kita cek dengan findFirst untuk menghindari issue null!=null pada PostgreSQL unique index
  console.log("📜 Memeriksa Policy GLOBAL version 1...");
  const dendaTier = {
    mode: "PER_BLOK",
    blokMenit: 15,
    nominalPerBlok: 5000,
    hitungSetelahGrace: true,
    maksKaliHargaHarianPer24Jam: 1,
  };

  const policyData = {
    scope: "GLOBAL" as const,
    scopeKey: null,
    version: 1,
    effectiveFrom: new Date("2025-01-01T00:00:00.000Z"),
    billingMode: "HYBRID" as const,
    hargaPerJam: 10000,
    hargaHarian: 150000,
    minDurasiJam: 12,
    hargaMinimum: null,
    diskonMingguan: 10,
    diskonBulanan: 20,
    bufferJam: 2,
    bufferAntarJemput: 3,
    dendaTier,
    graceMenit: 15,
    depositNominal: 200000,
    jamBuka: "08:00",
    jamTutup: "20:00",
    biayaLuarJam: 25000,
    pendingTimeoutMenit: 120,
    maxDurasiHari: 30,
    refundH3Persen: 100,
    refundH1Persen: 50,
    refundNoShowPersen: 0,
    createdBy: owner.id,
    changeReason: "Seed awal",
  };

  const existingPolicy = await prisma.policy.findFirst({
    where: {
      scope: "GLOBAL",
      scopeKey: null,
      version: 1,
    },
  });

  if (existingPolicy) {
    await prisma.policy.update({
      where: { id: existingPolicy.id },
      data: policyData,
    });
    console.log(`✅ Policy GLOBAL version 1 diperbarui (id: ${existingPolicy.id})`);
  } else {
    const createdPolicy = await prisma.policy.create({
      data: policyData,
    });
    console.log(`✅ Policy GLOBAL version 1 dibuat (id: ${createdPolicy.id})`);
  }

  // 3. Seed 3 tipe motor (masing-masing 2 unit, total 6 unit)
  console.log("🏍️ Menyimpan data armada motor...");
  const unitsToSeed = [
    // Matic 125cc
    {
      platNomor: "AB 1234 XY",
      tipe: "Matic 125cc",
      slug: "vario-125-ab1234xy",
      status: "READY" as const,
    },
    {
      platNomor: "AB 5678 CD",
      tipe: "Matic 125cc",
      slug: "scoopy-ab5678cd",
      status: "READY" as const,
    },
    // Bebek 110cc
    {
      platNomor: "AB 2345 EF",
      tipe: "Bebek 110cc",
      slug: "supra-x-ab2345ef",
      status: "READY" as const,
    },
    {
      platNomor: "AB 6789 GH",
      tipe: "Bebek 110cc",
      slug: "revo-fit-ab6789gh",
      status: "READY" as const,
    },
    // Sport 150cc
    {
      platNomor: "AB 3456 IJ",
      tipe: "Sport 150cc",
      slug: "cb150r-ab3456ij",
      status: "READY" as const,
    },
    {
      platNomor: "AB 7890 KL",
      tipe: "Sport 150cc",
      slug: "vixion-ab7890kl",
      status: "READY" as const,
    },
  ];

  for (const unit of unitsToSeed) {
    const savedUnit = await prisma.unit.upsert({
      where: { slug: unit.slug },
      update: {
        platNomor: unit.platNomor,
        tipe: unit.tipe,
        status: unit.status,
      },
      create: {
        platNomor: unit.platNomor,
        tipe: unit.tipe,
        slug: unit.slug,
        status: unit.status,
      },
    });
    console.log(`   - Unit ${savedUnit.tipe} (${savedUnit.platNomor}) siap.`);
  }

  // 4. Seed SystemSetting
  console.log("⚙️ Menyimpan SystemSetting...");
  const settingsToSeed = [
    {
      key: "whatsapp_number",
      value: "6281234567890",
    },
    {
      key: "dp_persen",
      value: 30,
    },
    {
      key: "maintenance_mode",
      value: false,
    },
  ];

  for (const setting of settingsToSeed) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {
        value: setting.value,
      },
      create: {
        key: setting.key,
        value: setting.value,
      },
    });
    console.log(`   - Setting ${setting.key}: ${JSON.stringify(setting.value)}`);
  }

  console.log("🎉 Seeding database selesai!");
}

main()
  .catch((e) => {
    console.error("❌ Terjadi kesalahan saat seeding database:", e);
    process.exit(1);
  })
  .finally(async () => {
    try {
      const { prisma } = await import("../src/lib/prisma");
      await prisma.$disconnect();
    } catch {
      // ignore
    }
  });
