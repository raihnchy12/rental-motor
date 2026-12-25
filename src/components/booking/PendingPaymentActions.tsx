"use client";

import { useCallback, useState } from "react";
import { Clock, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Countdown } from "./Countdown";

interface PendingPaymentActionsProps {
  deadlineISO: string;
  serverNowISO: string;
  waLink: string | null;
}

/**
 * Section client-side untuk halaman sukses saat status PENDING.
 *
 * - Menampilkan countdown sisa waktu pembayaran.
 * - Tombol "Konfirmasi via WhatsApp" aktif selama countdown > 0.
 * - Saat expired: tampilkan banner merah, sembunyikan tombol WA.
 */
export function PendingPaymentActions({
  deadlineISO,
  serverNowISO,
  waLink,
}: PendingPaymentActionsProps) {
  // Initial state: kalau deadline sudah lewat saat mount → langsung expired,
  // tidak perlu tunggu tick pertama (hindari flash countdown).
  const [expired, setExpired] = useState(() => {
    return new Date(deadlineISO).getTime() <= new Date(serverNowISO).getTime();
  });

  const handleExpire = useCallback(() => {
    setExpired(true);
  }, []);

  if (expired) {
    return (
      <div
        role="alert"
        className="border-destructive/50 bg-destructive/10 text-destructive space-y-2 rounded-md border p-4 text-sm"
      >
        <p className="font-semibold">Waktu pembayaran DP habis, booking dibatalkan otomatis</p>
        <p className="text-destructive/80 text-xs">
          Hubungi admin jika Anda perlu perpanjangan waktu. Booking akan dibatalkan oleh sistem
          secara otomatis.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="bg-card flex items-center justify-center gap-2 rounded-md border p-3">
        <Clock className="text-primary h-4 w-4" />
        <span className="text-muted-foreground text-sm">Sisa waktu:</span>
        <Countdown
          deadlineISO={deadlineISO}
          serverNowISO={serverNowISO}
          onExpire={handleExpire}
          className="font-mono text-base font-bold"
        />
      </div>

      {waLink && (
        <a
          href={waLink}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "default" }), "w-full")}
        >
          <MessageCircle className="mr-2 h-4 w-4" />
          Konfirmasi via WhatsApp
        </a>
      )}
    </div>
  );
}
