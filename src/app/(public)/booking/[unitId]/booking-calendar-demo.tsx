"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { AvailabilityCalendar } from "@/components/booking/AvailabilityCalendar";
import { TimePicker } from "@/components/booking/TimePicker";
import { useHargaPreview } from "@/components/booking/useHargaPreview";
import { BookingForm } from "@/components/booking/BookingForm";
import { parseWIBToUTC, formatWIB } from "@/lib/utils";
import type { PolicyData } from "@/lib/policy";
import type { BookingFormValues } from "@/lib/zod-schemas";
import { createBooking } from "@/server/actions/booking";
import { AlertCircle, Receipt } from "lucide-react";
import { toast } from "sonner";

interface DemoProps {
  unitId: string;
  unitLabel: string;
  policy: PolicyData;
  dpPersen: number;
  /** ISO string — pre-fill dari halaman detail motor (CAT-002) */
  initialMulai?: string | null;
  initialSelesai?: string | null;
}

// ⚡ Helper: konversi ISO UTC → Date dengan komponen tahun/bulan/hari WIB
// (untuk react-day-picker yang bekerja dengan tanggal lokal)
function isoToWIBDate(iso: string): Date | null {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "01";
  return new Date(Number(p("year")), Number(p("month")) - 1, Number(p("day")));
}

// ⚡ Helper: ambil "HH:mm" WIB dari ISO
function isoToWIBTime(iso: string): string | null {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "00";
  return `${p("hour")}:${p("minute")}`;
}

export function BookingCalendarDemo({
  unitId,
  unitLabel,
  policy,
  dpPersen,
  initialMulai,
  initialSelesai,
}: DemoProps) {
  const router = useRouter();

  // Lazy init state dengan initial range dari query params (CAT-002)
  const [range, setRange] = useState<DateRange | undefined>(() => {
    if (!initialMulai || !initialSelesai) return undefined;
    const from = isoToWIBDate(initialMulai);
    const to = isoToWIBDate(initialSelesai);
    if (!from || !to) return undefined;
    if (to < from) return undefined;
    return { from, to };
  });

  const [time, setTime] = useState<{ start: string; end: string }>(() => {
    const start = initialMulai ? isoToWIBTime(initialMulai) : null;
    const end = initialSelesai ? isoToWIBTime(initialSelesai) : null;

    // Kalau hasil parse = "00:00" (date-only, bukan ada jam spesifik),
    // override dengan jam operasional
    const isDateOnly = start === "00:00" && end === "00:00";

    return {
      start: isDateOnly ? policy.jamBuka : (start ?? policy.jamBuka),
      end: isDateOnly ? "12:00" : (end ?? "12:00"),
    };
  });

  const [denganAntarJemput, setDenganAntarJemput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  function handleSelectRange(r: DateRange | undefined) {
    setRange(r);
    setServerError(null);
  }
  function handleChangeTime(t: { start: string; end: string }) {
    setTime(t);
    setServerError(null);
  }

  let utcStart: Date | null = null;
  let utcEnd: Date | null = null;
  let displayEnd = "";

  if (range?.from) {
    const startDateStr = toDateInputValue(range.from);
    utcStart = parseWIBToUTC(`${startDateStr}T${time.start}`);

    if (range.to) {
      const endDateStr = toDateInputValue(range.to);
      utcEnd = parseWIBToUTC(`${endDateStr}T${time.end}`);

      if (time.end <= time.start && startDateStr === endDateStr) {
        utcEnd.setDate(utcEnd.getDate() + 1);
      }
      displayEnd = formatWIB(utcEnd, { dateStyle: "long", timeStyle: "short" });
    }
  }

  const { isValid, errors, harga } = useHargaPreview({
    mulai: utcStart,
    selesai: utcEnd,
    policy,
    denganAntarJemput,
  });

  const finalTotal = harga?.total ?? 0;
  const dpNominal = Math.ceil((finalTotal * dpPersen) / 100);
  const deposit = policy.depositNominal;

  async function onSubmitBooking(data: BookingFormValues) {
    if (!isValid || !utcStart || !utcEnd) {
      toast.error("Jadwal belum lengkap atau tidak valid.");
      return;
    }

    // Override field jadwal & antar-jemput dengan state terkini
    // (useForm.defaultValues hanya dibaca sekali saat mount)
    const dataToSend: BookingFormValues = {
      ...data,
      unitId,
      mulai: utcStart.toISOString(),
      selesai: utcEnd.toISOString(),
      denganAntarJemput,
    };

    setIsSubmitting(true);
    setServerError(null);

    try {
      const result = await createBooking(dataToSend);

      if (result.ok) {
        toast.success("Booking berhasil dibuat!");
        router.push(`/booking/sukses/${result.kode}`);
        return;
      }

      let errorMsg = "Gagal membuat booking. Silakan coba lagi.";

      if (result.error === "CAPTCHA_GAGAL") {
        errorMsg =
          "Verifikasi CAPTCHA gagal atau sudah kadaluarsa. Selesaikan verifikasi lalu coba lagi.";
      } else if (result.error === "SLOT_BENTROK") {
        errorMsg =
          "Maaf, tanggal dan jam ini baru saja dipesan oleh orang lain. Silakan pilih jadwal lain.";
      } else if (result.error === "JADWAL_TIDAK_VALID") {
        errorMsg = result.message || "Jadwal tidak valid.";
      } else if (result.error === "MAINTENANCE_MODE") {
        errorMsg = "Sistem sedang dalam perbaikan. Coba lagi nanti.";
      } else if (result.error === "UNIT_TIDAK_TERSEDIA") {
        errorMsg = "Maaf, unit motor ini sedang tidak tersedia atau dalam perbaikan.";
      } else if (result.error === "TIDAK_DAPAT_DIPROSES") {
        errorMsg = "Maaf, permintaan Anda tidak dapat diproses saat ini. Silakan hubungi admin.";
      } else if (result.error === "TERLALU_BANYAK_PENDING") {
        errorMsg =
          "Anda memiliki terlalu banyak pesanan yang belum dibayar. Selesaikan pembayaran sebelumnya.";
      } else if (result.error === "INVALID_INPUT") {
        errorMsg = "Data yang dikirim tidak valid. Periksa kembali isian form Anda.";
      } else if (result.error === "SISTEM_ERROR") {
        errorMsg = "Terjadi kesalahan sistem. Silakan coba lagi beberapa saat.";
      }

      setServerError(errorMsg);
      toast.error("Gagal Booking", { description: errorMsg, duration: 6000 });
      setIsSubmitting(false);
    } catch (err) {
      console.error(err);
      const msg = "Terjadi kesalahan sistem saat memproses booking. Silakan coba lagi.";
      setServerError(msg);
      toast.error(msg);
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <AvailabilityCalendar unitId={unitId} selected={range} onSelect={handleSelectRange} />

      {range?.from && (
        <>
          <TimePicker
            jamBuka={policy.jamBuka}
            jamTutup={policy.jamTutup}
            biayaLuarJam={policy.biayaLuarJam}
            value={time}
            onChange={handleChangeTime}
          />

          <div className="bg-muted/20 flex items-center gap-2 rounded-lg border p-4">
            <input
              type="checkbox"
              id="antarJemput"
              checked={denganAntarJemput}
              onChange={(e) => setDenganAntarJemput(e.target.checked)}
              className="h-4 w-4"
            />
            <label htmlFor="antarJemput" className="cursor-pointer text-sm font-medium">
              Gunakan layanan Antar-Jemput
            </label>
          </div>
        </>
      )}

      {range?.from && (
        <div className="bg-card rounded-lg border shadow-sm">
          <div className="bg-muted/10 border-b p-4">
            <h3 className="flex items-center gap-2 font-semibold">
              <Receipt className="h-5 w-5" /> Ringkasan Pesanan
            </h3>
          </div>

          <div className="space-y-4 p-4 text-sm">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-muted-foreground text-xs">Mulai</p>
                <p className="font-medium">
                  {formatWIB(utcStart!, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Selesai</p>
                <p className="font-medium">{displayEnd || "(Belum dipilih)"}</p>
              </div>
            </div>

            {utcStart && utcEnd ? (
              !isValid && errors.length > 0 ? (
                <div className="bg-destructive/10 text-destructive flex items-start gap-2 rounded-md p-3 text-xs">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <ul className="list-disc space-y-1 pl-4">
                    {errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              ) : harga ? (
                <div className="space-y-2 border-t pt-4">
                  {harga.rincian.map((r, i) => (
                    <div key={i} className="text-muted-foreground flex justify-between">
                      <span>{r.label}</span>
                      <span>Rp {r.nominal.toLocaleString("id-ID")}</span>
                    </div>
                  ))}

                  <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold">
                    <span>Total</span>
                    <span>Rp {finalTotal.toLocaleString("id-ID")}</span>
                  </div>
                  <div className="text-primary flex justify-between font-medium">
                    <span>DP yang harus dibayar ({dpPersen}%)</span>
                    <span>Rp {dpNominal.toLocaleString("id-ID")}</span>
                  </div>
                  <div className="text-muted-foreground flex justify-between pt-1 text-xs">
                    <span>+ Deposit (Dikembalikan nanti)</span>
                    <span>Rp {deposit.toLocaleString("id-ID")}</span>
                  </div>
                </div>
              ) : (
                <div className="text-muted-foreground border-t pt-4 text-xs">
                  Menghitung harga...
                </div>
              )
            ) : null}

            {utcStart && utcEnd && (
              <div className="text-muted-foreground mt-4 border-t pt-4 font-mono text-[10px]">
                <p>UTC Start: {utcStart.toISOString()}</p>
                <p>UTC End: {utcEnd.toISOString()}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {utcStart && utcEnd && (
        <div className="mt-8">
          <BookingForm
            unitId={unitId}
            mulai={utcStart}
            selesai={utcEnd}
            denganAntarJemput={denganAntarJemput}
            onSubmit={onSubmitBooking}
            isLoading={isSubmitting}
            disabled={!isValid || !harga}
            serverError={serverError}
            confirmSummary={{
              unitLabel,
              mulaiLabel: formatWIB(utcStart, {
                dateStyle: "medium",
                timeStyle: "short",
              }),
              selesaiLabel: displayEnd || "(Belum dipilih)",
              totalLabel: harga ? `Rp ${finalTotal.toLocaleString("id-ID")}` : "(Menghitung...)",
              dpLabel: harga ? `Rp ${dpNominal.toLocaleString("id-ID")}` : "(Menghitung...)",
              depositLabel: deposit > 0 ? `Rp ${deposit.toLocaleString("id-ID")}` : undefined,
              antarJemputLabel: denganAntarJemput ? "Ya, Antar-Jemput" : "Ambil Sendiri",
            }}
          />
        </div>
      )}
    </div>
  );
}

function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
