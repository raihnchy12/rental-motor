import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  console.log("⏱️  Ukur round-trip ke PostgreSQL (Windows + Docker)...\n");

  // Warm-up 3 kali
  for (let i = 0; i < 3; i++) {
    await prisma.$queryRaw`SELECT 1`;
  }

  const N = 20;
  const times: number[] = [];

  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    await prisma.$queryRaw`SELECT 1`;
    const dt = performance.now() - t0;
    times.push(dt);
  }

  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(N * 0.5)];
  const p95 = times[Math.floor(N * 0.95)];
  const avg = times.reduce((s, t) => s + t, 0) / N;

  console.log(`Hasil (N=${N}, query "SELECT 1"):`);
  console.log(`  Min  : ${times[0]?.toFixed(2)} ms`);
  console.log(`  p50  : ${p50?.toFixed(2)} ms`);
  console.log(`  p95  : ${p95?.toFixed(2)} ms`);
  console.log(`  Max  : ${times[N - 1]?.toFixed(2)} ms`);
  console.log(`  Avg  : ${avg.toFixed(2)} ms`);
  console.log(`\nInterpretasi:`);
  console.log(`  - Jika p50 > 100ms → round-trip Windows+Docker adalah bottleneck utama`);
  console.log(`  - Jika p50 < 20ms  → round-trip OK, bottleneck di tempat lain`);

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
