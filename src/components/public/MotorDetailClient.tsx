"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { ShoppingCart, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const AvailabilityCalendar = dynamic(
  () => import("@/components/booking/AvailabilityCalendar").then((mod) => mod.AvailabilityCalendar),
  {
    ssr: true,
    loading: () => <Skeleton className="h-[320px] w-full rounded-md" />,
  }
);

interface MotorDetailClientProps {
  unitId: string;
  isAvailable: boolean;
}

export function MotorDetailClient({ unitId, isAvailable }: MotorDetailClientProps) {
  const router = useRouter();
  const [range, setRange] = useState<DateRange | undefined>();

  if (!isAvailable) {
    return (
      <div className="space-y-3">
        <div className="bg-destructive/10 text-destructive flex items-start gap-2 rounded-md p-3 text-sm">
          <Wrench className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Motor ini sedang dalam masa maintenance. Silakan pilih motor lain.</span>
        </div>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => router.push("/motor")}
        >
          Lihat Motor Lain
        </Button>
      </div>
    );
  }

  function handleOrder() {
    // ⚡ FIX: hanya butuh `from`. Kalau `to` undefined, pakai `from` (same-day).
    if (range?.from) {
      const to = range.to ?? range.from;
      const params = new URLSearchParams({
        mulai: range.from.toISOString(),
        selesai: to.toISOString(),
      });
      router.push(`/booking/${unitId}?${params.toString()}`);
    } else {
      router.push(`/booking/${unitId}`);
    }
  }

  return (
    <>
      <AvailabilityCalendar unitId={unitId} selected={range} onSelect={setRange} />
      <Button type="button" onClick={handleOrder} size="lg" className="w-full">
        <ShoppingCart className="mr-2 h-4 w-4" />
        Pesan Sekarang
      </Button>
      {/* ⚡ FIX: hint tampil saat `from` terisi, tidak harus `to` juga */}
      {range?.from && (
        <p className="text-muted-foreground text-center text-xs">
          {range.to
            ? "Tanggal terpilih akan diisi otomatis di halaman booking"
            : "Anda bisa memilih tanggal selesai di halaman booking"}
        </p>
      )}
    </>
  );
}
