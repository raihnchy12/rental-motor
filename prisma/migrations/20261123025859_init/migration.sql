-- CreateEnum
CREATE TYPE "Role" AS ENUM ('OWNER', 'STAFF');

-- CreateEnum
CREATE TYPE "UnitStatus" AS ENUM ('READY', 'RENTED', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "PolicyScope" AS ENUM ('GLOBAL', 'TYPE', 'UNIT');

-- CreateEnum
CREATE TYPE "BillingMode" AS ENUM ('HOURLY', 'HYBRID', 'FULL_DAY');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'ACTIVE', 'RETURNED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'LATE');

-- CreateEnum
CREATE TYPE "ExtendStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'STAFF',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" TEXT NOT NULL,
    "platNomor" TEXT NOT NULL,
    "tipe" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "UnitStatus" NOT NULL DEFAULT 'READY',
    "policyId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Blackout" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "mulai" TIMESTAMPTZ(3) NOT NULL,
    "selesai" TIMESTAMPTZ(3) NOT NULL,
    "alasan" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Blackout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Policy" (
    "id" TEXT NOT NULL,
    "scope" "PolicyScope" NOT NULL,
    "scopeKey" TEXT,
    "version" INTEGER NOT NULL,
    "effectiveFrom" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "billingMode" "BillingMode" NOT NULL DEFAULT 'HYBRID',
    "hargaPerJam" INTEGER NOT NULL,
    "hargaHarian" INTEGER NOT NULL,
    "minDurasiJam" INTEGER NOT NULL DEFAULT 12,
    "hargaMinimum" INTEGER,
    "diskonMingguan" INTEGER NOT NULL DEFAULT 0,
    "diskonBulanan" INTEGER NOT NULL DEFAULT 0,
    "bufferJam" INTEGER NOT NULL DEFAULT 2,
    "bufferAntarJemput" INTEGER NOT NULL DEFAULT 3,
    "dendaTier" JSONB NOT NULL,
    "graceMenit" INTEGER NOT NULL DEFAULT 15,
    "depositNominal" INTEGER NOT NULL DEFAULT 0,
    "jamBuka" TEXT NOT NULL DEFAULT '08:00',
    "jamTutup" TEXT NOT NULL DEFAULT '20:00',
    "biayaLuarJam" INTEGER NOT NULL DEFAULT 0,
    "pendingTimeoutMenit" INTEGER NOT NULL DEFAULT 120,
    "maxDurasiHari" INTEGER NOT NULL DEFAULT 30,
    "refundH3Persen" INTEGER NOT NULL DEFAULT 100,
    "refundH1Persen" INTEGER NOT NULL DEFAULT 50,
    "refundNoShowPersen" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "changeReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "noHp" TEXT NOT NULL,
    "email" TEXT,
    "ktpUrl" TEXT,
    "simUrl" TEXT,
    "isBlacklisted" BOOLEAN NOT NULL DEFAULT false,
    "lateCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "kodeBooking" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "mulai" TIMESTAMPTZ(3) NOT NULL,
    "selesai" TIMESTAMPTZ(3) NOT NULL,
    "bufferSampai" TIMESTAMPTZ(3) NOT NULL,
    "denganAntarJemput" BOOLEAN NOT NULL DEFAULT false,
    "policyVersionId" TEXT NOT NULL,
    "policySnapshot" JSONB NOT NULL,
    "hargaDasar" INTEGER NOT NULL,
    "diskon" INTEGER NOT NULL DEFAULT 0,
    "totalHarga" INTEGER NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "dikonfirmasiAt" TIMESTAMPTZ(3),
    "diambilAt" TIMESTAMPTZ(3),
    "dikembalikanAt" TIMESTAMPTZ(3),
    "dpNominal" INTEGER,
    "dpBuktiUrl" TEXT,
    "depositNominal" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "periode" tstzrange,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtendRequest" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "tambahanJam" INTEGER NOT NULL,
    "status" "ExtendStatus" NOT NULL DEFAULT 'PENDING',
    "alasanTolak" TEXT,
    "hargaTambahan" INTEGER,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ExtendRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PenaltyLog" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "telatMenit" INTEGER NOT NULL,
    "tierLabel" TEXT NOT NULL,
    "dendaNominal" INTEGER NOT NULL,
    "alasanOverride" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PenaltyLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_platNomor_key" ON "Unit"("platNomor");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_slug_key" ON "Unit"("slug");

-- CreateIndex
CREATE INDEX "Unit_status_idx" ON "Unit"("status");

-- CreateIndex
CREATE INDEX "Unit_tipe_idx" ON "Unit"("tipe");

-- CreateIndex
CREATE INDEX "Blackout_unitId_mulai_selesai_idx" ON "Blackout"("unitId", "mulai", "selesai");

-- CreateIndex
CREATE INDEX "Policy_scope_scopeKey_effectiveFrom_idx" ON "Policy"("scope", "scopeKey", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "Policy_scope_scopeKey_version_key" ON "Policy"("scope", "scopeKey", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_noHp_key" ON "Customer"("noHp");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_kodeBooking_key" ON "Booking"("kodeBooking");

-- CreateIndex
CREATE INDEX "Booking_unitId_status_mulai_bufferSampai_idx" ON "Booking"("unitId", "status", "mulai", "bufferSampai");

-- CreateIndex
CREATE INDEX "Booking_customerId_idx" ON "Booking"("customerId");

-- CreateIndex
CREATE INDEX "Booking_status_createdAt_idx" ON "Booking"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ExtendRequest_bookingId_status_idx" ON "ExtendRequest"("bookingId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PenaltyLog_bookingId_key" ON "PenaltyLog"("bookingId");

-- CreateIndex
CREATE INDEX "AuditLog_entityId_idx" ON "AuditLog"("entityId");

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "Policy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Blackout" ADD CONSTRAINT "Blackout_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtendRequest" ADD CONSTRAINT "ExtendRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenaltyLog" ADD CONSTRAINT "PenaltyLog_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
