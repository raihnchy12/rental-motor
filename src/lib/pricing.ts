import type { PolicyData } from "@/lib/policy";

export interface HitungHargaResult {
  durasiJam: number;
  hari: number;
  hargaDasar: number;
  diskon: number;
  diskonPersen: number;
  hargaMinimumDipakai: boolean;
  total: number;
  rincian: { label: string; nominal: number }[];
}

export function hitungHarga(
  mulai: Date,
  selesai: Date,
  policy: PolicyData,
  options?: { biayaLuarJam?: number }
): HitungHargaResult {
  const durasiMenit = (selesai.getTime() - mulai.getTime()) / 60000;

  if (durasiMenit <= 0) {
    throw new Error("INVALID_DURATION: Waktu selesai harus lebih lambat dari waktu mulai");
  }

  const durasiJam = Math.ceil(durasiMenit / 60);
  const hari = Math.floor(durasiJam / 24);

  let hargaDasar = 0;

  if (policy.billingMode === "HYBRID") {
    if (durasiJam < policy.minDurasiJam) {
      hargaDasar = policy.minDurasiJam * policy.hargaPerJam;
    } else if (durasiJam < 24) {
      hargaDasar = Math.min(durasiJam * policy.hargaPerJam, policy.hargaHarian);
    } else {
      const sisaJam = durasiJam % 24;
      const biayaSisaJam = Math.min(sisaJam * policy.hargaPerJam, policy.hargaHarian);
      hargaDasar = hari * policy.hargaHarian + biayaSisaJam;
    }
  } else if (policy.billingMode === "HOURLY") {
    hargaDasar = Math.max(durasiJam, policy.minDurasiJam) * policy.hargaPerJam;
  } else if (policy.billingMode === "FULL_DAY") {
    hargaDasar = Math.ceil(durasiJam / 24) * policy.hargaHarian;
  }

  let diskonPersen = 0;
  if (hari >= 30) {
    diskonPersen = policy.diskonBulanan;
  } else if (hari >= 7) {
    diskonPersen = policy.diskonMingguan;
  }

  const diskon = Math.round((hargaDasar * diskonPersen) / 100);
  let total = hargaDasar - diskon;

  let hargaMinimumDipakai = false;
  if (policy.hargaMinimum !== null && total < policy.hargaMinimum) {
    total = policy.hargaMinimum;
    hargaMinimumDipakai = true;
  }

  // 🔥 PERBAIKAN LOGIKA LABEL (Agar tulisan minimal 12 jam muncul di UI) 🔥
  const isMinDurasi = durasiJam < policy.minDurasiJam;
  const labelDurasi = isMinDurasi
    ? `Sewa ${policy.minDurasiJam} jam (Minimal)`
    : `Sewa ${hari > 0 ? `${hari} hari ` : ""}${durasiJam % 24} jam`;

  const rincian = [{ label: labelDurasi, nominal: hargaDasar }];

  if (diskon > 0) {
    rincian.push({ label: `Diskon ${diskonPersen}%`, nominal: -diskon });
  }

  if (hargaMinimumDipakai) {
    rincian.push({ label: "Penyesuaian Harga Minimum", nominal: total - (hargaDasar - diskon) });
  }

  // Masukkan biaya luar jam ke total & rincian
  const biayaLuarJam = options?.biayaLuarJam ?? 0;
  if (biayaLuarJam > 0) {
    total += biayaLuarJam;
    rincian.push({ label: "Biaya luar jam", nominal: biayaLuarJam });
  }

  return { durasiJam, hari, hargaDasar, diskon, diskonPersen, hargaMinimumDipakai, total, rincian };
}

export function validateBookingWindow(
  mulai: Date,
  selesai: Date,
  policy: PolicyData,
  now = new Date()
) {
  const errors: string[] = [];
  const kejadianLuarJam: ("PENGAMBILAN" | "PENGEMBALIAN")[] = [];
  let totalBiayaLuarJam = 0;

  if (selesai <= mulai) {
    errors.push("Waktu selesai harus lebih lambat dari waktu mulai.");
  }

  if (mulai.getTime() < now.getTime() - 5 * 60 * 1000) {
    errors.push("Waktu mulai tidak boleh di masa lalu.");
  }

  const durasiJam = (selesai.getTime() - mulai.getTime()) / (1000 * 60 * 60);
  if (durasiJam > policy.maxDurasiHari * 24) {
    errors.push(`Durasi sewa melebihi batas maksimal ${policy.maxDurasiHari} hari.`);
  }

  // Cek Jam Operasional (WIB = UTC + 7)
  const getWIBTime = (date: Date) => {
    const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return wib.toISOString().slice(11, 16); // Format "HH:mm"
  };

  const startWIB = getWIBTime(mulai);
  const endWIB = getWIBTime(selesai);

  if (startWIB < policy.jamBuka || startWIB >= policy.jamTutup) {
    kejadianLuarJam.push("PENGAMBILAN");
    totalBiayaLuarJam += policy.biayaLuarJam;
  }

  if (endWIB < policy.jamBuka || endWIB >= policy.jamTutup) {
    kejadianLuarJam.push("PENGEMBALIAN");
    totalBiayaLuarJam += policy.biayaLuarJam;
  }

  return { ok: errors.length === 0, errors, biayaLuarJam: totalBiayaLuarJam, kejadianLuarJam };
}
