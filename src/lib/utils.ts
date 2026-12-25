export { cn } from "cn";
import { randomInt } from "crypto";

/**
 * Mengubah teks menjadi slug URL huruf kecil yang hanya berisi `a-z`, `0-9`, dan `-`
 * tanpa tanda hubung ganda maupun di awal/akhir.
 */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ============================================================
// HELPER WAKTU (WIB <-> UTC) - AVL-006
// ============================================================

export const WIB = "Asia/Jakarta";

/**
 * Format Date (UTC) ke string WIB untuk ditampilkan di UI.
 * Contoh: "10 Des 2026, 08:00"
 */
export function formatWIB(
  date: Date | string | null | undefined,
  opts?: Intl.DateTimeFormatOptions
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB,
    dateStyle: "medium",
    timeStyle: "short",
    ...opts,
  }).format(d);
}

/**
 * Konversi string dari input datetime-local (WIB) ke Date UTC.
 * Contoh input: "2026-12-10T08:30" (dianggap WIB) -> Date UTC (01:30Z)
 */
export function parseWIBToUTC(wibString: string): Date {
  if (!wibString) throw new Error("String waktu kosong");
  // Jika string belum ada timezone, tambahkan +07:00
  const isoString = wibString.length === 16 ? `${wibString}:00+07:00` : `${wibString}+07:00`;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) throw new Error("Format waktu tidak valid");
  return date;
}

/**
 * Format Date (UTC) ke string untuk value input datetime-local (WIB).
 * Mengembalikan format "YYYY-MM-DDTHH:mm".
 */
export function toWIBInput(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";

  // Mendapatkan komponen waktu dalam zona WIB
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: WIB,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(d);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";

  const yyyy = getPart("year");
  const mm = getPart("month");
  const dd = getPart("day");
  const hh = getPart("hour") === "24" ? "00" : getPart("hour");
  const min = getPart("minute");

  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Mendapatkan batas awal (00:00:00.000 WIB) dan akhir (23:59:59.999 WIB)
 * untuk suatu tanggal, dikembalikan dalam bentuk Date UTC.
 */
export function wibDayBounds(date: Date): { start: Date; end: Date } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: WIB,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [yyyy, mm, dd] = formatter.format(date).split("-");

  const startStr = `${yyyy}-${mm}-${dd}T00:00:00.000+07:00`;
  const endStr = `${yyyy}-${mm}-${dd}T23:59:59.999+07:00`;

  return {
    start: new Date(startStr),
    end: new Date(endStr),
  };
}

/**
 * Mendapatkan format "HH:mm" dalam WIB dari suatu Date.
 */
export function wibHm(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/**
 * Format Date ke "YYYY-MM-DD" berdasarkan komponen LOKAL browser.
 * Cocok untuk keperluan UI kalender (tanggal, bukan timestamp).
 */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Format Date ke "YYYY-MM" berdasarkan komponen LOKAL browser.
 * Dipakai sebagai key query cache untuk kalender.
 */
export function toMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

// ============================================================
// diffObjects — untuk riwayat versi Policy (POL-005)
// ============================================================
export interface DiffEntry {
  field: string;
  dari: unknown;
  ke: unknown;
}

const DIFF_IGNORE_KEYS = new Set([
  "id",
  "createdAt",
  "updatedAt",
  "createdBy",
  "version",
  "scope",
  "scopeKey",
  "changeReason",
  "effectiveFrom",
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
}

function normalizeValue(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  return v;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Date) return a.toISOString() === b;
  if (b instanceof Date) return a === b.toISOString();
  if (typeof a === "object" && typeof b === "object" && a !== null && b !== null) {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

function collectDiffs(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  prefix: string,
  ignore: Set<string>
): DiffEntry[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const result: DiffEntry[] = [];

  for (const key of Array.from(keys).sort()) {
    if (ignore.has(key)) continue;

    const valA = a[key];
    const valB = b[key];
    const fieldName = prefix ? `${prefix}.${key}` : key;

    const aIsObj = isPlainObject(valA);
    const bIsObj = isPlainObject(valB);

    if (aIsObj && bIsObj) {
      result.push(
        ...collectDiffs(
          valA as Record<string, unknown>,
          valB as Record<string, unknown>,
          fieldName,
          ignore
        )
      );
      continue;
    }

    if (!deepEqual(valA, valB)) {
      result.push({
        field: fieldName,
        dari: normalizeValue(valA),
        ke: normalizeValue(valB),
      });
    }
  }

  return result;
}

/**
 * Bandingkan dua objek Policy dan kembalikan daftar field yang berubah.
 * - Nested object di-flatten dengan dot-notation (dendaTier.blokMenit).
 * - `dari`/`ke` = undefined/null artinya field baru atau dihapus.
 * - Field internal (id, createdAt, version, dsb.) diabaikan.
 */
export function diffObjects(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  options: { ignore?: string[] } = {}
): DiffEntry[] {
  const ignore = options.ignore
    ? new Set([...DIFF_IGNORE_KEYS, ...options.ignore])
    : DIFF_IGNORE_KEYS;
  return collectDiffs(before ?? {}, after ?? {}, "", ignore);
}

/**
 * Menghasilkan kode booking unik 6 karakter Crockford Base32.
 * Menggunakan crypto.randomInt agar lebih aman dari tabrakan.
 * Alfabet: "0123456789ABCDEFGHJKMNPQRSTVWXYZ" (tanpa I, L, O, U)
 */
export function generateKode(): string {
  const chars = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(randomInt(0, chars.length));
  }
  return `RMJ-${result}`;
}

// ============================================================
// Mask nomor HP — SUC-004
// ============================================================

/**
 * Mask nomor HP untuk display publik.
 * Format: pertahankan 4 digit awal + 3 digit akhir, sisanya bintang.
 *
 * Contoh:
 *   "08123456789"   → "0812****789"    (11 digit)
 *   "081234567890"  → "0812*****890"   (12 digit)
 *   "0812345678"    → "0812***678"     (10 digit)
 *   "+62 812-3456"  → "6281******456"  (strip non-digit dulu)
 *
 * Return "—" untuk null/undefined/kosong.
 */
export function maskNoHp(noHp: string | null | undefined): string {
  if (!noHp) return "—";
  const clean = noHp.replace(/\D/g, "");
  if (clean.length < 7) return clean || "—";
  const first4 = clean.slice(0, 4);
  const last3 = clean.slice(-3);
  const midLen = clean.length - 7;
  return `${first4}${"*".repeat(midLen)}${last3}`;
}

/**
 * Format angka menjadi Rupiah dengan pemisah ribuan titik.
 * Contoh: 150000 → "Rp 150.000"
 */
export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}
