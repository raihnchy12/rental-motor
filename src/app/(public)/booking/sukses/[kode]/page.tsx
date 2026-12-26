import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { headers } from "next/headers";
import { BookingStatus } from "@prisma/client";
import { CheckCircle2, Clock, Info, ArrowRight, AlertCircle } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { cn, formatWIB, maskNoHp } from "@/lib/utils";
import { rateLimit, secondsUntilReset } from "@/lib/rate-limit";
import { buildDPConfirmationMessage, buildWhatsAppLink } from "@/lib/whatsapp";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { CopyKodeButton } from "./copy-kode-button";
import { PendingPaymentActions } from "@/components/booking/PendingPaymentActions";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  // ⚡ SUC-004: JANGAN sertakan kode booking di title/description —
  // bisa leak ke Sentry error log, browser history, atau analytics.
  return {
    title: "Detail Booking",
    description: "Detail booking rental motor Anda",
    robots: { index: false, follow: false },
  };
}

type StatusStyle = {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
  className?: string;
};

function getStatusStyle(status: BookingStatus): StatusStyle {
  switch (status) {
    case "PENDING":
      return {
        label: "Menunggu Pembayaran DP",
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
      return { label: "Sedang Aktif", variant: "default" };
    case "CANCELLED":
      return { label: "Dibatalkan", variant: "destructive" };
    case "NO_SHOW":
      return { label: "No-Show", variant: "destructive" };
    case "LATE":
      return { label: "Terlambat", variant: "destructive" };
    case "RETURNED":
      return { label: "Sudah Dikembalikan", variant: "default" };
    case "COMPLETED":
      return { label: "Selesai", variant: "outline" };
    default:
      return { label: status, variant: "outline" };
  }
}

export default async function BookingSuksesPage({ params }: { params: Promise<{ kode: string }> }) {
  // ⚡ SUC-004: Rate limit per IP (30 req/menit) SEBELUM lookup DB.
  //
  // Booking code = 6 char Crockford base32 = ~30 bit entropy (1B kombinasi).
  // Tanpa rate limit: brute force 1 IP ~63 hari. Dengan limit ini: sama,
  // tapi distributed attacker juga terhambat signifikan. Halaman ini
  // adalah orakel "kode valid?" — tanpa rate limit, brute force jadi
  // trivial. Rate limit = defense in depth.
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";

  const rl = await rateLimit(`booking-lookup:${ip}`, {
    limit: 30,
    windowSec: 60,
  });

  if (!rl.ok) {
    const retryAfter = secondsUntilReset(rl.resetAt);
    return (
      <main className="container mx-auto max-w-3xl p-4 py-8 md:p-6">
        <Card className="mx-auto max-w-md text-center">
          <CardHeader>
            <div className="bg-destructive/10 mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full">
              <AlertCircle className="text-destructive h-8 w-8" />
            </div>
            <CardTitle className="text-xl">Terlalu Banyak Permintaan</CardTitle>
            <CardDescription>
              Anda telah melakukan terlalu banyak permintaan ke halaman ini. Silakan coba lagi dalam{" "}
              <span className="font-semibold">{retryAfter} detik</span>.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  const { kode } = await params;

  // ⚡ SUC-004: Query hanya field yang ditampilkan.
  // - `customer.noHp` DIAMBIL untuk di-mask (bukan ditampilkan raw).
  // - `ktpUrl`, `simUrl`, `email` TIDAK di-select — tidak akan pernah
  //   dikirim ke client, tidak akan leak.
  const booking = await prisma.booking.findUnique({
    where: { kodeBooking: kode },
    include: {
      unit: { select: { platNomor: true, tipe: true, slug: true } },
      customer: { select: { nama: true, noHp: true } },
    },
  });

  if (!booking) {
    notFound();
  }

  const isPending = booking.status === "PENDING";
  const statusStyle = getStatusStyle(booking.status);

  const dpNominal = booking.dpNominal ?? 0;
  const depositNominal = booking.depositNominal ?? 0;

  // ⚡ SUC-004: Mask noHp — pertahankan 4 awal + 3 akhir
  const maskedNoHp = maskNoHp(booking.customer.noHp);

  const snap = booking.policySnapshot as Record<string, unknown> | null;
  const pendingTimeoutMenit =
    typeof snap?.pendingTimeoutMenit === "number" ? snap.pendingTimeoutMenit : 120;

  const waSetting = await prisma.systemSetting.findUnique({
    where: { key: "whatsapp_number" },
  });
  const whatsappNumber =
    typeof waSetting?.value === "string" && waSetting.value.trim() !== ""
      ? waSetting.value.trim()
      : null;

  const batasPembayaran = new Date(booking.createdAt.getTime() + pendingTimeoutMenit * 60 * 1000);

  const serverNowIso = new Date().toISOString();

  const waMessage = buildDPConfirmationMessage({
    kodeBooking: booking.kodeBooking,
    nama: booking.customer.nama,
    totalHarga: booking.totalHarga,
    dpNominal,
  });

  const waLink = buildWhatsAppLink({
    phoneNumber: whatsappNumber,
    message: waMessage,
  });

  return (
    <main className="container mx-auto max-w-3xl space-y-6 p-4 py-8 md:p-6">
      {/* Header */}
      <div className="space-y-2 text-center">
        {isPending ? (
          <>
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-yellow-100 dark:bg-yellow-900/30">
              <Clock className="h-8 w-8 text-yellow-600 dark:text-yellow-400" />
            </div>
            <h1 className="text-2xl font-bold md:text-3xl">Booking Berhasil Dibuat!</h1>
            <p className="text-muted-foreground text-sm">
              Selesaikan pembayaran DP sebelum batas waktu untuk mengunci slot Anda.
            </p>
          </>
        ) : (
          <>
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <CheckCircle2 className="h-8 w-8 text-green-600 dark:text-green-400" />
            </div>
            <h1 className="text-2xl font-bold md:text-3xl">Detail Booking</h1>
            <p className="text-muted-foreground text-sm">Status booking Anda saat ini.</p>
          </>
        )}
      </div>

      {/* Kode booking besar (copyable) */}
      <Card className="border-primary/20 border-2">
        <CardHeader className="pb-2">
          <CardDescription className="text-center">Kode Booking Anda</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <code className="font-mono text-2xl font-bold tracking-wider md:text-3xl">
              {booking.kodeBooking}
            </code>
            <CopyKodeButton kode={booking.kodeBooking} />
          </div>
          <p className="text-muted-foreground text-xs">
            Simpan kode ini untuk pengecekan status dan referensi pembayaran.
          </p>
        </CardContent>
      </Card>

      {/* Status badge */}
      <div className="flex justify-center">
        <Badge
          variant={statusStyle.variant}
          className={cn("px-3 py-1 text-sm", statusStyle.className)}
        >
          {statusStyle.label}
        </Badge>
      </div>

      {/* Detail booking */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Detail Booking</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Nama Penyewa</span>
            <span className="text-right font-medium">{booking.customer.nama}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">No. HP</span>
            <span className="text-right font-mono font-medium">{maskedNoHp}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Unit</span>
            <span className="text-right font-medium">
              {booking.unit.platNomor}{" "}
              <span className="text-muted-foreground">({booking.unit.tipe})</span>
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Mulai</span>
            <span className="text-right font-medium">
              {formatWIB(booking.mulai, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              WIB
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Selesai</span>
            <span className="text-right font-medium">
              {formatWIB(booking.selesai, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              WIB
            </span>
          </div>
          {booking.denganAntarJemput && (
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Layanan</span>
              <span className="text-right font-medium">Antar-Jemput</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Rincian pembayaran */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rincian Pembayaran</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Biaya Sewa</span>
            <span>Rp {booking.hargaDasar.toLocaleString("id-ID")}</span>
          </div>
          {booking.diskon > 0 && (
            <div className="flex justify-between gap-4 text-green-600 dark:text-green-400">
              <span>Diskon</span>
              <span>-Rp {booking.diskon.toLocaleString("id-ID")}</span>
            </div>
          )}
          <div className="flex justify-between gap-4 border-t pt-2 text-base font-semibold">
            <span>Total</span>
            <span>Rp {booking.totalHarga.toLocaleString("id-ID")}</span>
          </div>
          <div className="text-primary flex justify-between gap-4 border-t pt-3 text-base font-bold">
            <span>DP yang harus dibayar</span>
            <span>Rp {dpNominal.toLocaleString("id-ID")}</span>
          </div>
          {depositNominal > 0 && (
            <div className="text-muted-foreground flex justify-between gap-4 text-xs">
              <span>+ Deposit (dikembalikan saat pengembalian)</span>
              <span>Rp {depositNominal.toLocaleString("id-ID")}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Instruksi pembayaran DP (hanya PENDING) */}
      {isPending && (
        <Card className="border-yellow-300 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-900/10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Info className="h-5 w-5 text-yellow-600 dark:text-yellow-400" />
              Instruksi Pembayaran DP
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Transfer DP sebesar{" "}
                <span className="font-bold">Rp {dpNominal.toLocaleString("id-ID")}</span> ke
                rekening yang akan diinformasikan oleh admin.
              </li>
              <li>
                Kirim bukti transfer dan kode booking{" "}
                <code className="font-mono font-bold">{booking.kodeBooking}</code> ke WhatsApp
                admin.
              </li>
              <li>
                Admin akan mengkonfirmasi pembayaran Anda. Status booking berubah menjadi{" "}
                <span className="font-semibold">CONFIRMED</span>.
              </li>
            </ol>

            <div className="bg-card space-y-1 rounded-md border p-3">
              <p className="text-muted-foreground text-xs">Batas waktu pembayaran</p>
              <p className="font-semibold">
                {formatWIB(batasPembayaran, {
                  dateStyle: "full",
                  timeStyle: "short",
                })}{" "}
                WIB
              </p>
              <p className="text-muted-foreground text-xs">
                Booking akan dibatalkan otomatis jika DP tidak dibayar sebelum waktu tersebut.
              </p>
            </div>

            <PendingPaymentActions
              deadlineISO={batasPembayaran.toISOString()}
              serverNowISO={serverNowIso}
              waLink={waLink}
            />
          </CardContent>
        </Card>
      )}

      {/* Aksi navigasi */}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Link href="/" className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}>
          Kembali ke Beranda
        </Link>
        <Link
          href="/cek-booking"
          className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
        >
          Cek Status Booking
          <ArrowRight className="ml-2 h-4 w-4" />
        </Link>
      </div>
    </main>
  );
}
