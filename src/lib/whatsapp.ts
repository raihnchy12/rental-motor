export interface DPConfirmationParams {
  kodeBooking: string;
  nama: string;
  totalHarga: number;
  dpNominal: number;
}

/**
 * Build pesan WhatsApp untuk konfirmasi DP booking.
 *
 * Format multi-line terstruktur:
 * ```
 * Halo, saya ingin konfirmasi DP booking
 * Kode Booking: RMJ-XXXXXX
 * Atas Nama: <nama>
 * DP: Rp <dp>
 * Total Harga: Rp <total>
 * ```
 *
 * `toLocaleString("id-ID")` memastikan pemisah ribuan pakai titik (Rp 150.000).
 * Newline (`\n`) akan di-encode oleh `encodeURIComponent` di `buildWhatsAppLink`
 * menjadi `%0A`, yang ditangani dengan benar oleh WhatsApp.
 */
export function buildDPConfirmationMessage(params: DPConfirmationParams): string {
  const { kodeBooking, nama, totalHarga, dpNominal } = params;
  return [
    "Halo, saya ingin konfirmasi DP booking",
    `Kode Booking: ${kodeBooking}`,
    `Atas Nama: ${nama}`,
    `DP: Rp ${dpNominal.toLocaleString("id-ID")}`,
    `Total Harga: Rp ${totalHarga.toLocaleString("id-ID")}`,
  ].join("\n");
}

/**
 * Normalisasi nomor WA ke format internasional (62xxx).
 * - Strip semua non-digit.
 * - Kalau diawali "0" (format lokal Indonesia) → convert ke "62xxx".
 * - Kalau sudah "62xxx" → pakai apa adanya.
 */
function normalizeWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  return digits;
}

/**
 * Build URL wa.me dengan pesan ter-encode.
 * Return null jika nomor kosong / tidak valid (tidak bisa dibuka).
 */
export function buildWhatsAppLink(params: {
  phoneNumber: string | null | undefined;
  message: string;
}): string | null {
  const number = normalizeWhatsAppNumber(params.phoneNumber ?? "");
  if (!number) return null;

  const encodedMessage = encodeURIComponent(params.message);
  return `https://wa.me/${number}?text=${encodedMessage}`;
}
