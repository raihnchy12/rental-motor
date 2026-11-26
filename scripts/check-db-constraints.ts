import "dotenv/config";
import { Pool } from "pg";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("[db:check] GAGAL: environment variable DATABASE_URL belum diatur.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });

  try {
    // 1. Cek kolom "periode" pada tabel "Booking"
    const columnResult = await pool.query<{ exists: boolean }>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'Booking'
          AND column_name = 'periode'
      ) AS "exists"
      `
    );

    const hasPeriodeColumn = Boolean(columnResult.rows[0]?.exists);
    if (!hasPeriodeColumn) {
      console.error('[db:check] GAGAL: Kolom "periode" tidak ditemukan pada tabel "Booking".');
      process.exit(1);
    }

    // 2. Cek constraint "no_overlap_bookings" bertipe 'x' (exclusion) pada tabel "Booking"
    const constraintResult = await pool.query<{ exists: boolean }>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'Booking'
          AND c.conname = 'no_overlap_bookings'
          AND c.contype = 'x'
      ) AS "exists"
      `
    );

    const hasExclusionConstraint = Boolean(constraintResult.rows[0]?.exists);
    if (!hasExclusionConstraint) {
      console.error(
        '[db:check] GAGAL: Exclusion constraint "no_overlap_bookings" (contype = \'x\') tidak ditemukan pada tabel "Booking".'
      );
      process.exit(1);
    }

    console.log(
      '[db:check] OK: Kolom "periode" dan exclusion constraint "no_overlap_bookings" terverifikasi pada tabel "Booking".'
    );
  } catch (error) {
    console.error("[db:check] ERROR saat memeriksa constraint database:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
