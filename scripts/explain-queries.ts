import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

interface ExplainPlanNode {
  "Node Type"?: string;
  "Index Name"?: string;
  "Index Cond"?: string;
  "Relation Name"?: string;
  "Actual Total Time"?: number;
  Plans?: ExplainPlanNode[];
}

interface ExplainRow {
  "QUERY PLAN": Array<{
    Plan: ExplainPlanNode;
    "Execution Time": number;
    "Planning Time": number;
  }>;
}

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  const sampleUnit = await prisma.unit.findFirst({
    where: { slug: { startsWith: "loadtest-" } },
    select: { id: true },
  });
  if (!sampleUnit) {
    console.error("❌ Tidak ada unit load-test. Jalankan seed-load dulu.");
    process.exit(1);
  }

  console.log(`\n========================================`);
  console.log(`Sample unit: ${sampleUnit.id}`);
  console.log(`========================================\n`);

  console.log("[1/2] EXPLAIN ANALYZE — cekBentrok (single unit)...\n");
  const mulai1 = new Date(Date.now() + 7 * 86400000).toISOString();
  const bufferSampai1 = new Date(Date.now() + 9 * 86400000).toISOString();

  const q1 = await prisma.$queryRawUnsafe<ExplainRow[]>(`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT EXISTS(
      SELECT 1 FROM "Booking"
      WHERE "unitId" = '${sampleUnit.id}'
        AND "status" IN ('PENDING','CONFIRMED','ACTIVE','RETURNED','LATE')
        AND tstzrange("mulai", "bufferSampai", '[)')
            && tstzrange('${mulai1}'::timestamptz, '${bufferSampai1}'::timestamptz, '[)')
    ) as exists
  `);

  const plan1 = q1[0]?.["QUERY PLAN"]?.[0];
  if (plan1) {
    console.log(`  Node Type      : ${plan1.Plan["Node Type"]}`);
    console.log(`  Index Name     : ${plan1.Plan["Index Name"] || "—"}`);
    console.log(`  Index Cond     : ${plan1.Plan["Index Cond"] || "—"}`);
    console.log(`  Execution Time : ${plan1["Execution Time"]} ms`);
    console.log(`  Planning Time  : ${plan1["Planning Time"]} ms`);
  }
  console.log("");

  console.log("[2/2] EXPLAIN ANALYZE — listAvailableUnits (grouped raw)...\n");
  const allUnits = await prisma.unit.findMany({
    where: { slug: { startsWith: "loadtest-" }, status: { not: "MAINTENANCE" } },
    select: { id: true },
    take: 45,
  });
  const unitIdsList = allUnits.map((u) => `'${u.id}'`).join(",");
  const mulai2 = new Date(Date.now() + 7 * 86400000).toISOString();
  const bufferSampai2 = new Date(Date.now() + 9 * 86400000).toISOString();

  const q2 = await prisma.$queryRawUnsafe<ExplainRow[]>(`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT DISTINCT "unitId" FROM (
      SELECT "unitId" FROM "Booking"
      WHERE "unitId" IN (${unitIdsList})
        AND "status" IN ('PENDING','CONFIRMED','ACTIVE','RETURNED','LATE')
        AND tstzrange("mulai", "bufferSampai", '[)')
            && tstzrange('${mulai2}'::timestamptz, '${bufferSampai2}'::timestamptz, '[)')
      UNION ALL
      SELECT "unitId" FROM "Blackout"
      WHERE "unitId" IN (${unitIdsList})
        AND "mulai" < '${bufferSampai2}'::timestamptz
        AND "selesai" > '${mulai2}'::timestamptz
    ) AS sub
  `);

  const plan2 = q2[0]?.["QUERY PLAN"]?.[0];
  if (plan2) {
    console.log(`  Top Node       : ${plan2.Plan["Node Type"]}`);
    console.log(`  Execution Time : ${plan2["Execution Time"]} ms`);
    console.log(`  Planning Time  : ${plan2["Planning Time"]} ms`);

    function walk(node: ExplainPlanNode, depth = 0) {
      if (!node) return;
      const indent = "  ".repeat(depth + 1);
      console.log(
        `${indent}→ ${node["Node Type"]}${node["Index Name"] ? ` [${node["Index Name"]}]` : ""}${node["Relation Name"] ? ` (${node["Relation Name"]})` : ""}${node["Actual Total Time"] !== undefined ? ` ${node["Actual Total Time"].toFixed(2)}ms` : ""}`
      );
      if (node.Plans) for (const child of node.Plans) walk(child, depth + 1);
    }
    console.log("\n  Query tree:");
    walk(plan2.Plan);
  }

  console.log(`\n========================================`);
  console.log(`Interpretasi:`);
  console.log(
    `- Jika "Node Type: Seq Scan" muncul pada Booking/Blackout besar, pertimbangkan index tambahan.`
  );
  console.log(`- "Index Scan" atau "Index Only Scan" = ✅ baik.`);
  console.log(`- "Bitmap Heap Scan" + "Bitmap Index Scan" = ✅ juga baik untuk IN list.`);
  console.log(`========================================\n`);

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
