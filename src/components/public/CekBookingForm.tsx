"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Loader2, Search } from "lucide-react";

import { cekBookingSchema, type CekBookingFormValues } from "@/lib/zod-schemas";
import { lookupBooking } from "@/server/actions/booking";
import type { BookingLookupResult } from "@/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CekBookingResult } from "@/components/public/CekBookingResult";

function mapLookupError(errorCode: string): string {
  switch (errorCode) {
    case "BOOKING_TIDAK_DITEMUKAN":
      return "Booking tidak ditemukan. Periksa kembali kode booking dan nomor HP Anda.";
    case "INVALID_INPUT":
      return "Format kode booking atau nomor HP tidak valid.";
    case "TERLALU_BANYAK_PERCOBAAN":
      return "Terlalu banyak percobaan, coba lagi beberapa saat lagi.";
    default:
      return "Terjadi kesalahan, silakan coba lagi.";
  }
}

export function CekBookingForm() {
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [result, setResult] = useState<BookingLookupResult | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<CekBookingFormValues>({
    resolver: zodResolver(cekBookingSchema),
    defaultValues: {
      kodeBooking: "",
      noHp: "",
    },
  });

  const kodeRegistration = register("kodeBooking");

  const onSubmit = handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      try {
        const res = await lookupBooking(values);
        if (res.ok) {
          setResult(res.data);
          return;
        }
        setResult(null);
        setServerError(mapLookupError(res.error));
      } catch {
        setResult(null);
        setServerError("Terjadi kesalahan, silakan coba lagi.");
      }
    });
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="kodeBooking">Kode Booking</Label>
              <Input
                id="kodeBooking"
                placeholder="RMJ-ABC123"
                autoComplete="off"
                disabled={isPending}
                aria-invalid={Boolean(errors.kodeBooking)}
                aria-describedby={errors.kodeBooking ? "kodeBooking-error" : undefined}
                {...kodeRegistration}
                onChange={(e) => {
                  const upper = e.target.value.toUpperCase();
                  setValue("kodeBooking", upper, { shouldValidate: false });
                }}
              />
              {errors.kodeBooking && (
                <p
                  id="kodeBooking-error"
                  className="text-destructive flex items-center gap-1 text-xs"
                >
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{errors.kodeBooking.message}</span>
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="noHp">Nomor HP (WhatsApp)</Label>
              <Input
                id="noHp"
                type="tel"
                placeholder="081234567890"
                autoComplete="tel"
                disabled={isPending}
                aria-invalid={Boolean(errors.noHp)}
                aria-describedby={errors.noHp ? "noHp-error" : undefined}
                {...register("noHp")}
              />
              {errors.noHp && (
                <p id="noHp-error" className="text-destructive flex items-center gap-1 text-xs">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{errors.noHp.message}</span>
                </p>
              )}
            </div>

            {serverError && (
              <div
                role="alert"
                className="border-destructive/50 bg-destructive/10 text-destructive flex items-start gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Memeriksa...
                </>
              ) : (
                <>
                  <Search className="mr-2 h-4 w-4" />
                  Cek Booking
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {result && <CekBookingResult data={result} />}
    </div>
  );
}
