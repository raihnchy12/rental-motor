-- CreateExtension
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- AlterTable
-- Kolom "periode" sebelumnya dibuat sebagai kolom biasa pada migrasi awal.
-- Drop kolom dan buat ulang sebagai GENERATED ALWAYS AS (tstzrange("mulai", "bufferSampai", '[)')) STORED.
ALTER TABLE "Booking" DROP COLUMN "periode";
ALTER TABLE "Booking" ADD COLUMN "periode" tstzrange GENERATED ALWAYS AS (tstzrange("mulai", "bufferSampai", '[)')) STORED;

-- AddConstraint
ALTER TABLE "Booking" ADD CONSTRAINT "no_overlap_bookings" EXCLUDE USING gist (
    "unitId" WITH =,
    "periode" WITH &&
) WHERE ("status" IN ('PENDING', 'CONFIRMED', 'ACTIVE', 'RETURNED', 'LATE'));
