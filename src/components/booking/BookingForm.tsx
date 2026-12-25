"use client";

import { useState, useCallback, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { bookingSchema, type BookingFormValues } from "@/lib/zod-schemas";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { FileUpload } from "@/components/booking/FileUpload";
import { Turnstile } from "@/components/shared/Turnstile";
import Link from "next/link";
import { AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface BookingConfirmSummary {
  unitLabel: string;
  mulaiLabel: string;
  selesaiLabel: string;
  totalLabel: string;
  dpLabel: string;
  depositLabel?: string;
  antarJemputLabel?: string;
}

interface BookingFormProps {
  unitId: string;
  mulai: Date | null;
  selesai: Date | null;
  denganAntarJemput: boolean;
  onSubmit: (data: BookingFormValues) => void;
  isLoading?: boolean;
  disabled?: boolean;
  confirmSummary?: BookingConfirmSummary;
  /**
   * Error dari server (mis. "CAPTCHA_GAGAL", "SLOT_BENTROK").
   * Ditampilkan inline di form + auto-reset Turnstile widget.
   */
  serverError?: string | null;
}

export function BookingForm({
  unitId,
  mulai,
  selesai,
  denganAntarJemput,
  onSubmit,
  isLoading,
  disabled,
  confirmSummary,
  serverError,
}: BookingFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [showConfirm, setShowConfirm] = useState(false);
  const [pendingData, setPendingData] = useState<BookingFormValues | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<BookingFormValues>({
    resolver: zodResolver(bookingSchema),
    defaultValues: {
      unitId,
      nama: "",
      noHp: "",
      email: "",
      mulai: mulai?.toISOString(),
      selesai: selesai?.toISOString(),
      denganAntarJemput,
      ktpFileKey: "",
      simFileKey: "",
      setujuSK: false,
      turnstileToken: "",
      idempotencyKey,
    },
  });

  const ktpKey = watch("ktpFileKey");
  const simKey = watch("simFileKey");
  const turnstileToken = watch("turnstileToken");

  // Auto-reset Turnstile saat serverError masuk (mis. token kadaluarsa / CAPTCHA_GAGAL)
  // → setValue token = "", lalu increment turnstileKey untuk force re-mount widget
  useEffect(() => {
    if (serverError) {
      setValue("turnstileToken", "", { shouldValidate: false });
      setTurnstileKey((k) => k + 1);
    }
  }, [serverError, setValue]);

  const handleTurnstileVerify = useCallback(
    (token: string) => {
      setValue("turnstileToken", token, { shouldValidate: true });
    },
    [setValue]
  );

  const handleTurnstileExpire = useCallback(() => {
    setValue("turnstileToken", "", { shouldValidate: true });
  }, [setValue]);

  const handleFormValid = handleSubmit((data) => {
    setPendingData(data);
    setShowConfirm(true);
  });

  function handleConfirmBooking() {
    if (!pendingData || isLoading) return;
    const data = pendingData;
    setPendingData(null);
    setShowConfirm(false);
    onSubmit(data);
  }

  function handleCancelBooking() {
    if (isLoading) return;
    setPendingData(null);
    setShowConfirm(false);
  }

  return (
    <>
      <form
        onSubmit={handleFormValid}
        className="bg-card space-y-6 rounded-lg border p-6 shadow-sm"
      >
        <div>
          <h3 className="text-lg font-semibold">Data Diri Penyewa</h3>
          <p className="text-muted-foreground text-sm">
            Pastikan data sesuai dengan KTP/SIM yang akan diserahkan.
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nama">Nama Lengkap (Sesuai KTP)</Label>
            <Input
              id="nama"
              placeholder="Cth: Budi Santoso"
              disabled={isLoading || disabled}
              {...register("nama")}
            />
            {errors.nama && (
              <p className="text-destructive flex items-center gap-1 text-xs">
                <AlertCircle className="h-3 w-3" /> {errors.nama.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="noHp">Nomor WhatsApp</Label>
            <Input
              id="noHp"
              type="tel"
              placeholder="Cth: 081234567890"
              disabled={isLoading || disabled}
              {...register("noHp")}
            />
            {errors.noHp && (
              <p className="text-destructive flex items-center gap-1 text-xs">
                <AlertCircle className="h-3 w-3" /> {errors.noHp.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">
              Email <span className="text-muted-foreground font-normal">(Opsional)</span>
            </Label>
            <Input
              id="email"
              type="email"
              placeholder="Cth: budi@gmail.com"
              disabled={isLoading || disabled}
              {...register("email")}
            />
            {errors.email && (
              <p className="text-destructive flex items-center gap-1 text-xs">
                <AlertCircle className="h-3 w-3" /> {errors.email.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
            <div className="space-y-2">
              <FileUpload
                label="KTP"
                value={ktpKey}
                onUploadSuccess={(key) => setValue("ktpFileKey", key, { shouldValidate: true })}
              />
              {errors.ktpFileKey && (
                <p className="text-destructive text-xs">{errors.ktpFileKey.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <FileUpload
                label="SIM C"
                value={simKey}
                onUploadSuccess={(key) => setValue("simFileKey", key, { shouldValidate: true })}
              />
              {errors.simFileKey && (
                <p className="text-destructive text-xs">{errors.simFileKey.message}</p>
              )}
            </div>
          </div>

          {/* Turnstile Captcha */}
          <div className="pt-2">
            <Label className="mb-2 block">Verifikasi Keamanan</Label>
            <Turnstile
              key={turnstileKey}
              onVerify={handleTurnstileVerify}
              onExpire={handleTurnstileExpire}
              onError={() => setValue("turnstileToken", "", { shouldValidate: true })}
            />
            {errors.turnstileToken && (
              <p className="text-destructive mt-2 flex items-center gap-1 text-xs">
                <AlertCircle className="h-3 w-3" /> {errors.turnstileToken.message}
              </p>
            )}
          </div>

          <div className="border-t pt-4">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                id="setujuSK"
                disabled={isLoading || disabled}
                className="text-primary focus:ring-primary mt-1 h-4 w-4 rounded border-gray-300"
                {...register("setujuSK")}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="setujuSK" className="cursor-pointer font-normal">
                  Saya menyetujui{" "}
                  <Link
                    href="/syarat-ketentuan"
                    target="_blank"
                    className="text-primary font-medium hover:underline"
                  >
                    Syarat & Ketentuan
                  </Link>{" "}
                  yang berlaku.
                </Label>
                {errors.setujuSK && (
                  <p className="text-destructive flex items-center gap-1 text-xs">
                    <AlertCircle className="h-3 w-3" /> {errors.setujuSK.message}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Inline server error banner */}
        {serverError && (
          <div
            role="alert"
            className="border-destructive/50 bg-destructive/10 text-destructive flex items-start gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        <Button
          type="submit"
          size="lg"
          className="h-12 w-full text-base"
          disabled={isLoading || disabled || !turnstileToken}
        >
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Memproses...
            </>
          ) : (
            "Lanjutkan ke Pembayaran"
          )}
        </Button>
      </form>

      {/* DIALOG KONFIRMASI */}
      <AlertDialog
        open={showConfirm}
        onOpenChange={(open) => {
          if (!open && !isLoading) {
            handleCancelBooking();
          }
        }}
      >
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldCheck className="text-primary h-5 w-5" />
              Konfirmasi Booking
            </AlertDialogTitle>
            <AlertDialogDescription>
              Pastikan data berikut sudah benar. Setelah dikonfirmasi,{" "}
              <span className="text-foreground font-semibold">slot akan dikunci</span> untuk Anda
              dan tidak bisa dipesan orang lain.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {confirmSummary && (
            <div className="bg-muted/30 space-y-2 rounded-md border p-4 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground shrink-0">Unit</span>
                <span className="text-right font-medium">{confirmSummary.unitLabel}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground shrink-0">Mulai</span>
                <span className="text-right font-medium">{confirmSummary.mulaiLabel}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground shrink-0">Selesai</span>
                <span className="text-right font-medium">{confirmSummary.selesaiLabel}</span>
              </div>
              {confirmSummary.antarJemputLabel && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground shrink-0">Layanan</span>
                  <span className="text-right font-medium">{confirmSummary.antarJemputLabel}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between gap-4 border-t pt-2">
                <span className="text-muted-foreground shrink-0">Total</span>
                <span className="text-right font-bold">{confirmSummary.totalLabel}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-primary shrink-0 font-medium">DP Dibayar</span>
                <span className="text-primary text-right font-bold">{confirmSummary.dpLabel}</span>
              </div>
              {confirmSummary.depositLabel && (
                <div className="text-muted-foreground flex justify-between gap-4 text-xs">
                  <span className="shrink-0">+ Deposit (dikembalikan)</span>
                  <span className="text-right">{confirmSummary.depositLabel}</span>
                </div>
              )}
            </div>
          )}

          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <AlertDialogCancel
              onClick={handleCancelBooking}
              disabled={isLoading}
              className="mt-0 min-h-[44px]"
            >
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleConfirmBooking();
              }}
              disabled={isLoading}
              className="bg-primary hover:bg-primary/90 min-h-[44px]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Memproses...
                </>
              ) : (
                "Ya, Konfirmasi Booking"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
