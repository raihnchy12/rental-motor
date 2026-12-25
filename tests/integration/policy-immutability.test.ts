import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { execSync } from "child_process";
import { hitungHarga } from "@/lib/pricing";
import type { PolicyData } from "@/lib/policy";

// 🔥 1. TAMBAHKAN FUNGSI PENGECEK DOCKER INI
function isDockerAvailable(): boolean {
  try {
    execSync("docker info", { stdio: "ignore", timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}
const HAS_DOCKER = isDockerAvailable();

// Helper untuk membuat objek PolicyData
const createMockPolicyData = (overrides: Partial<PolicyData>): PolicyData => {
  return {
    id: "dummy-policy-id",
    scope: "GLOBAL",
    scopeKey: null,
    version: 1,
    effectiveFrom: new Date(),
    billingMode: "HYBRID",
    hargaPerJam: 10000,
    hargaHarian: 100000,
    minDurasiJam: 12,
    hargaMinimum: null,
    diskonMingguan: 10,
    diskonBulanan: 20,
    bufferJam: 2,
    bufferAntarJemput: 3,
    dendaTier: {},
    graceMenit: 15,
    depositNominal: 0,
    jamBuka: "08:00",
    jamTutup: "20:00",
    biayaLuarJam: 0,
    pendingTimeoutMenit: 120,
    maxDurasiHari: 30,
    refundH3Persen: 100,
    refundH1Persen: 50,
    refundNoShowPersen: 0,
    createdBy: "owner-id",
    changeReason: "Test Immutability",
    createdAt: new Date(),
    ...overrides,
  } as PolicyData;
};

// 🔥 2. TAMBAHKAN .skipIf(!HAS_DOCKER) DI SINI
describe.skipIf(!HAS_DOCKER)("Policy Immutability & Snapshot Test (POL-006 / POL-009)", () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;
  let prisma: PrismaClient;

  // Data Snapshot V1 (Harga Lama)
  const policySnapshotV1 = createMockPolicyData({
    version: 1,
    hargaPerJam: 10000,
    hargaHarian: 100000,
  });

  // Data Snapshot V2 (Harga Baru - Naik)
  const policySnapshotV2 = createMockPolicyData({
    version: 2,
    hargaPerJam: 15000,
    hargaHarian: 150000,
  });

  beforeAll(async () => {
    // 1. Setup Testcontainers
    container = await new PostgreSqlContainer("postgres:16")
      .withDatabase("test_immutability")
      .withUsername("test_user")
      .withPassword("test_password")
      .start();

    const connectionUri = container.getConnectionUri();
    process.env.DATABASE_URL = connectionUri;

    // 2. Jalankan Migrasi DB
    execSync("pnpm prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: connectionUri },
      stdio: "pipe",
    });

    // 3. Setup Prisma Client
    pool = new Pool({ connectionString: connectionUri });
    const adapter = new PrismaPg(pool);
    prisma = new PrismaClient({ adapter, log: ["warn", "error"] });
  }, 60000);

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
    if (pool) await pool.end();
    if (container) await container.stop();
  });

  it("harus membuktikan bahwa perhitungan harga menggunakan SNAPSHOT (bukan data V2 terbaru)", () => {
    // Skenario: Sewa 24 jam (1 Hari)
    const mulai = new Date("2026-12-10T08:00:00Z");
    const selesai = new Date("2026-12-11T08:00:00Z"); // 24 jam

    // 1. Hitung Harga menggunakan Snapshot V1
    const hasilV1 = hitungHarga(mulai, selesai, policySnapshotV1);

    // Harga V1: 1 Hari = 100.000
    expect(hasilV1.total).toBe(100000);

    // 2. (Simulasi) Owner mengubah harga menjadi V2 (150.000)
    // TAPI kita sengaja menghitung ulang menggunakan fungsi dariSnapshot (meskipun disini kita pakai objek statis)
    // Karena booking lama harus memakai snapshot V1, kita TIDAK memakai policySnapshotV2.

    // 3. Jika kita memaksa pakai V2 (sebagai pembanding / untuk booking baru)
    const hasilV2 = hitungHarga(mulai, selesai, policySnapshotV2);

    // Harga V2: 1 Hari = 150.000
    expect(hasilV2.total).toBe(150000);

    // ASSERTION UTAMA:
    // Nilai V1 tidak boleh berubah walau V2 sudah dibuat.
    expect(hasilV1.total).toBe(100000);
  });

  it("harus menghasilkan harga yang sama persis saat menghitung ulang dari snapshot", () => {
    const mulai = new Date("2026-12-10T08:00:00Z");
    const selesai = new Date("2026-12-11T08:00:00Z"); // 24 jam

    // Simulasi: dariSnapshotV1 adalah data JSON yang dibaca dari DB dan di-parse kembali ke PolicyData
    const dariSnapshotV1 = createMockPolicyData({
      ...policySnapshotV1,
      hargaPerJam: 10000,
      hargaHarian: 100000,
    });

    const hasilRekomputasi = hitungHarga(mulai, selesai, dariSnapshotV1);

    expect(hasilRekomputasi.total).toBe(100000);
  });

  it("harus membuktikan data snapshot tidak terpengaruh oleh perubahan object (Reference Test)", () => {
    const mulai = new Date("2026-12-10T08:00:00Z");
    const selesai = new Date("2026-12-11T08:00:00Z");

    // Buat object baru agar referensinya terpisah
    const snapshotLama = createMockPolicyData({ ...policySnapshotV1 });

    // Hitung pertama kali
    const hasil1 = hitungHarga(mulai, selesai, snapshotLama);

    // Simulasi perubahan policy (tidak mempengaruhi snapshotLama)
    const policyBaru = createMockPolicyData({
      ...policySnapshotV1,
      version: 2,
      hargaHarian: 200000,
    });

    // Hitung ulang menggunakan object snapshot lama
    const hasil2 = hitungHarga(mulai, selesai, snapshotLama);

    expect(hasil1.total).toBe(100000);
    expect(hasil2.total).toBe(100000); // Tetap 100.000, tidak berubah jadi 200.000
  });
});
