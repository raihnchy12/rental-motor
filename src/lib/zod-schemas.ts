import { z } from "zod";

// ==========================================
// UNIT SCHEMAS (FLEET-002)
// ==========================================
export const unitSchema = z.object({
  id: z.string().optional(),
  platNomor: z
    .string()
    .trim()
    .min(1, "Plat nomor wajib diisi")
    .toUpperCase()
    .regex(/^[A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{0,3}$/, "Format plat tidak valid (contoh: AB 1234 CD)"),
  tipe: z
    .string()
    .trim()
    .min(2, "Tipe motor minimal 2 karakter")
    .max(50, "Tipe motor maksimal 50 karakter"),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]*$/, "Slug hanya boleh huruf kecil, angka, dan strip (-)")
    .optional()
    .or(z.literal("")),
});
export type UnitFormValues = z.infer<typeof unitSchema>;

export function resolveUnitSlug(tipe: string, platNomor: string, slug?: string | null): string {
  if (slug && slug.trim() !== "") return slug.trim();
  return `${tipe}-${platNomor}`
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// ==========================================
// UNIT STATUS SCHEMAS (FLEET-004)
// ==========================================
export const unitStatusEnum = z.enum(["READY", "RENTED", "MAINTENANCE"]);
export type UnitStatusValue = z.infer<typeof unitStatusEnum>;
export const setUnitStatusSchema = z.object({
  unitId: z.string().trim().min(1, "Unit ID wajib diisi"),
  status: unitStatusEnum,
  force: z.boolean().optional(),
});

// ==========================================
// POLICY SCHEMAS (POL-002 & POL-006)
// ==========================================
export const dendaTierSchema = z
  .object({
    mode: z.literal("PER_BLOK"),
    blokMenit: z.coerce
      .number()
      .int()
      .min(1, "Blok menit minimal 1")
      .max(120, "Blok menit maksimal 120"),
    nominalPerBlok: z.coerce.number().int().min(0, "Nominal per blok tidak boleh negatif"),
    hitungSetelahGrace: z.boolean(),
    maksKaliHargaHarianPer24Jam: z.coerce.number().min(0.5, "Minimal 0.5").max(5, "Maksimal 5"),
  })
  .refine((data) => data.nominalPerBlok * (60 / data.blokMenit) > 0, {
    message: "Denda per jam tidak boleh nol",
    path: ["nominalPerBlok"],
  });

export const policySchema = z
  .object({
    scope: z.enum(["GLOBAL", "TYPE", "UNIT"]),
    scopeKey: z.string().nullable().optional(),
    version: z.coerce.number().int().optional(),
    billingMode: z.enum(["HYBRID", "HOURLY", "FULL_DAY"]),
    hargaPerJam: z.coerce.number().int().min(1, "Harga per jam wajib diisi (min 1)"),
    hargaHarian: z.coerce.number().int().min(1, "Harga harian wajib diisi (min 1)"),
    minDurasiJam: z.coerce.number().int().min(1, "Minimal 1 jam").max(24, "Maksimal 24 jam"),
    hargaMinimum: z.coerce.number().int().min(0, "Tidak boleh negatif").nullable().optional(),
    diskonMingguan: z.coerce.number().int().min(0, "Min 0").max(100, "Maks 100"),
    diskonBulanan: z.coerce.number().int().min(0, "Min 0").max(100, "Maks 100"),
    bufferJam: z.coerce.number().int().min(0, "Min 0").max(24, "Maks 24"),
    bufferAntarJemput: z.coerce.number().int().min(0, "Min 0").max(24, "Maks 24"),
    dendaTier: dendaTierSchema,
    graceMenit: z.coerce.number().int().min(0, "Min 0").max(120, "Maks 120"),
    depositNominal: z.coerce.number().int().min(0, "Tidak boleh negatif"),
    jamBuka: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Format jam harus HH:mm"),
    jamTutup: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Format jam harus HH:mm"),
    biayaLuarJam: z.coerce.number().int().min(0, "Tidak boleh negatif"),
    pendingTimeoutMenit: z.coerce.number().int().min(5, "Min 5 menit").max(1440, "Maks 1440 menit"),
    maxDurasiHari: z.coerce.number().int().min(1, "Min 1 hari").max(90, "Maks 90 hari"),
    refundH3Persen: z.coerce.number().int().min(0, "Min 0").max(100, "Maks 100"),
    refundH1Persen: z.coerce.number().int().min(0, "Min 0").max(100, "Maks 100"),
    refundNoShowPersen: z.coerce.number().int().min(0, "Min 0").max(100, "Maks 100"),
    effectiveFrom: z.coerce.date().optional(),
    changeReason: z.string().min(5, "Alasan perubahan minimal 5 karakter"),
  })
  .superRefine((data, ctx) => {
    if (data.hargaHarian < data.minDurasiJam * data.hargaPerJam) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Harga harian tidak boleh lebih murah dari (Minimal Durasi x Harga Per Jam)",
        path: ["hargaHarian"],
      });
    }
    if (data.jamBuka >= data.jamTutup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Jam tutup harus lebih lambat dari jam buka",
        path: ["jamTutup"],
      });
    }
    const dendaPerJam = data.dendaTier.nominalPerBlok * (60 / data.dendaTier.blokMenit);
    if (dendaPerJam < data.hargaPerJam) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Peringatan: Denda per jam lebih murah dari harga sewa per jam.",
        path: ["dendaTier", "nominalPerBlok"],
      });
    }
  });
export type DendaTierValues = z.infer<typeof dendaTierSchema>;
export type PolicyFormValues = z.infer<typeof policySchema>;

export const policySnapshotSchema = z.object({
  id: z.string().optional(),
  scope: z.enum(["GLOBAL", "TYPE", "UNIT"]),
  scopeKey: z.string().nullable(),
  version: z.number().min(1),
  effectiveFrom: z.string(),
  billingMode: z.enum(["HYBRID", "HOURLY", "FULL_DAY"]),
  hargaPerJam: z.number().min(1),
  hargaHarian: z.number().min(1),
  minDurasiJam: z.number().min(1),
  hargaMinimum: z.number().nullable(),
  diskonMingguan: z.number().min(0),
  diskonBulanan: z.number().min(0),
  bufferJam: z.number().min(0),
  bufferAntarJemput: z.number().min(0),
  dendaTier: dendaTierSchema,
  graceMenit: z.number().min(0),
  depositNominal: z.number().min(0),
  jamBuka: z.string(),
  jamTutup: z.string(),
  biayaLuarJam: z.number().min(0),
  pendingTimeoutMenit: z.number().min(0),
  maxDurasiHari: z.number().min(1),
  refundH3Persen: z.number().min(0),
  refundH1Persen: z.number().min(0),
  refundNoShowPersen: z.number().min(0),
  createdBy: z.string(),
  changeReason: z.string().nullable(),
  createdAt: z.string().optional(),
  snapshotAt: z.string().optional(),
});
export type PolicySnapshot = z.infer<typeof policySnapshotSchema>;

// ==========================================
// BLACKOUT SCHEMAS (FLEET-002)
// ==========================================
export const blackoutSchema = z
  .object({
    id: z.string().optional(),
    unitId: z.string(),
    mulai: z.string().min(1),
    selesai: z.string().min(1),
    alasan: z.string().min(3),
  })
  .refine((data) => new Date(data.selesai) > new Date(data.mulai), {
    message: "Waktu selesai harus lebih lambat",
    path: ["selesai"],
  });
export type BlackoutFormValues = z.infer<typeof blackoutSchema>;

// ==========================================
// AVAILABILITY SCHEMAS (AVL)
// ==========================================
export const availabilitySchema = z.object({
  unitId: z.string().optional(),
  mulai: z.string().datetime({ offset: true }).or(z.string().datetime()),
  selesai: z.string().datetime({ offset: true }).or(z.string().datetime()),
  denganAntarJemput: z.boolean().optional(),
  tipe: z.string().optional(),
  mode: z.enum(["unit", "kalender"]).optional(),
  bulan: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
});

// ==========================================
// BOOKING SCHEMA LENGKAP (BKG-001)
// ==========================================
export function normalizeNoHp(val: string): string {
  let clean = val.replace(/\D/g, "");
  if (clean.startsWith("62")) clean = "0" + clean.slice(2);
  return clean;
}

const noHpSchema = z
  .string()
  .transform(normalizeNoHp)
  .pipe(z.string().regex(/^08\d{8,11}$/, "Format nomor HP tidak valid (contoh: 08123456789)"));

export const bookingSchema = z.object({
  unitId: z.string().min(1, "Unit ID tidak valid"),
  nama: z.string().min(2, "Nama minimal 2 karakter").max(100),
  noHp: noHpSchema,
  email: z.string().email("Format email tidak valid").optional().or(z.literal("")),
  mulai: z.string().datetime({ offset: true }).or(z.string().datetime()),
  selesai: z.string().datetime({ offset: true }).or(z.string().datetime()),
  denganAntarJemput: z.boolean(),
  ktpFileKey: z.string().min(1, "KTP wajib diunggah"),
  simFileKey: z.string().min(1, "SIM wajib diunggah"),
  setujuSK: z.boolean().refine((val) => val === true, {
    message: "Anda wajib menyetujui Syarat & Ketentuan",
  }),
  turnstileToken: z.string().min(1, "Verifikasi CAPTCHA wajib diselesaikan"),
  idempotencyKey: z.string().optional(), // <-- TAMBAHKAN BARIS INI
});

export type BookingFormValues = z.infer<typeof bookingSchema>;

// ==========================================
// CEK BOOKING SCHEMA (TRK-001)
// ==========================================
export const cekBookingSchema = z.object({
  kodeBooking: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^RMJ-[0-9A-HJKMNP-TV-Z]{6}$/, "Format kode booking tidak valid (contoh: RMJ-ABC123)"),
  noHp: noHpSchema,
});

export type CekBookingFormValues = z.infer<typeof cekBookingSchema>;
