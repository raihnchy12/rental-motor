import Link from "next/link";
import { ArrowRight } from "lucide-react";

import type { BookingLookupResult, BookingStatus } from "@/types";
import { cn, formatRupiah, formatWIB } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyKodeButton } from "@/app/(public)/booking/sukses/[kode]/copy-kode-button";

type StatusStyle = {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
  className?: string;
};

function getStatusStyle(status: BookingStatus): StatusStyle {
  switch (status) {
    case "PENDING":
      return {
        label: "Menunggu Pembayaran",
        variant: "secondary",
        className:
          "bg-yellow-100 text-yellow-900 border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-200",
      };
    case "CONFIRMED":
      return {
        label: "Dikonfirmasi",
        variant: "default",
        className:
          "bg-green-100 text-green-900 border-green-300 dark:bg-green-900/30 dark:text-green-200",
      };
    case "ACTIVE":
      return { label: "Sedang Disewa", variant: "default" };
    case "RETURNED":
      return { label: "Sudah Dikembalikan", variant: "default" };
    case "COMPLETED":
      return { label: "Selesai", variant: "outline" };
    case "CANCELLED":
      return { label: "Dibatalkan", variant: "destructive" };
    case "NO_SHOW":
      return { label: "Tidak Diambil", variant: "destructive" };
    case "LATE":
      return { label: "Terlambat", variant: "destructive" };
    default:
      return { label: status, variant: "outline" };
  }
}

export function CekBookingResult({ data }: { data: BookingLookupResult }) {
  const statusStyle = getStatusStyle(data.status);

  return (
    <Card className="border-primary/20">
      <CardHeader className="space-y-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardDescription>Kode Booking</CardDescription>
            <div className="mt-1 flex items-center gap-1.5">
              <CardTitle className="font-mono text-2xl tracking-wider">
                {data.kodeBooking}
              </CardTitle>
              <CopyKodeButton kode={data.kodeBooking} />
            </div>
          </div>
          <Badge
            variant={statusStyle.variant}
            className={cn("px-3 py-1 text-xs", statusStyle.className)}
          >
            {statusStyle.label}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 text-sm">
        <div className="space-y-2.5 border-t pt-4">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Unit</span>
            <span className="text-right font-medium">
              {data.unit.tipe}{" "}
              <span className="text-muted-foreground font-mono">({data.unit.platNomor})</span>
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Mulai</span>
            <span className="text-right font-medium">
              {formatWIB(data.mulai, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              WIB
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Selesai</span>
            <span className="text-right font-medium">
              {formatWIB(data.selesai, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              WIB
            </span>
          </div>
        </div>

        <div className="space-y-2 border-t pt-4">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Total Sewa</span>
            <span className="font-semibold">{formatRupiah(data.totalHarga)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">DP</span>
            <span className="text-primary font-semibold">{formatRupiah(data.dpNominal)}</span>
          </div>
          {data.depositNominal > 0 && (
            <div className="text-muted-foreground flex justify-between gap-4 text-xs">
              <span>Deposit (dikembalikan)</span>
              <span>{formatRupiah(data.depositNominal)}</span>
            </div>
          )}
        </div>

        {data.status === "PENDING" && (
          <div className="border-t pt-4">
            <Link
              href={`/booking/sukses/${data.kodeBooking}`}
              className={cn(buttonVariants({ variant: "default" }), "w-full")}
            >
              Lihat Instruksi Pembayaran
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
