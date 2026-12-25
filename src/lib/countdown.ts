/**
 * Format durasi (ms) menjadi teks ringkas.
 * - ≤ 0      : "00:00"
 * - < 1 menit: "45 detik"
 * - < 1 jam  : "12 menit 34 detik"
 * - ≥ 1 jam  : "1 jam 23 menit"
 *
 * Pure function — mudah di-unit test.
 */
export function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);

  if (totalSec < 60) return `${totalSec} detik`;

  const totalMin = Math.floor(totalSec / 60);
  const sec = totalSec % 60;

  if (totalMin < 60) {
    return `${totalMin} menit ${sec} detik`;
  }

  const hours = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  return `${hours} jam ${min} menit`;
}
