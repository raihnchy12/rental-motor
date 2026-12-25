import type { Metadata } from "next";
import Link from "next/link";
import { Bike, Filter, Tag, X } from "lucide-react";

import { listCatalog } from "@/server/queries/unit";
import { listAvailableUnits } from "@/server/queries/availability";
import { publicEnv } from "@/lib/env";
import { cn, formatRupiah, parseWIBToUTC } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const baseUrl = publicEnv.NEXT_PUBLIC_BASE_URL;

export const metadata: Metadata = {
  title: "Katalog Motor",
  description:
    "Daftar lengkap motor yang tersedia untuk disewa di Yogyakarta. Cek harga per jam, harian, dan ketersediaan unit secara real-time.",
  alternates: {
    canonical: `${baseUrl}/motor`,
  },
  openGraph: {
    type: "website",
    url: `${baseUrl}/motor`,
    title: "Katalog Motor | Rental Motor Yogyakarta",
    description:
      "Daftar lengkap motor yang tersedia untuk disewa di Yogyakarta dengan ketersediaan real-time.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Katalog Motor | Rental Motor Yogyakarta",
    description:
      "Daftar lengkap motor yang tersedia untuk disewa di Yogyakarta dengan ketersediaan real-time.",
  },
};

// Dynamic karena baca searchParams (quick check form dari beranda)
// export const revalidate tidak berlaku saat searchParams dipakai

export default async function MotorKatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const tanggal = typeof params.tanggal === "string" ? params.tanggal : "";
  const mulaiStr = typeof params.mulai === "string" ? params.mulai : "";
  const selesaiStr = typeof params.selesai === "string" ? params.selesai : "";

  const hasFilter = Boolean(tanggal && mulaiStr && selesaiStr);

  const catalog = await listCatalog();

  // Resolve availability per tipe kalau filter aktif
  let availableByTipe: Map<string, number> | null = null;
  if (hasFilter) {
    try {
      const mulaiDate = parseWIBToUTC(`${tanggal}T${mulaiStr}`);
      const selesaiDate = parseWIBToUTC(`${tanggal}T${selesaiStr}`);
      const avail = await listAvailableUnits({
        mulai: mulaiDate,
        selesai: selesaiDate,
      });
      availableByTipe = new Map();
      for (const u of avail) {
        availableByTipe.set(u.tipe, (availableByTipe.get(u.tipe) ?? 0) + 1);
      }
    } catch {
      availableByTipe = null;
    }
  }

  return (
    <main className="container mx-auto max-w-5xl px-4 py-8 md:py-12">
      <div className="mb-6">
        <h1 className="text-2xl font-bold md:text-3xl">Katalog Motor</h1>
        <p className="text-muted-foreground mt-1">
          Pilih motor terbaik untuk perjalanan Anda di Yogyakarta.
        </p>
      </div>

      {hasFilter && (
        <Card className="border-primary/20 bg-primary/5 mb-6">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="flex items-center gap-2 text-sm">
              <Filter className="h-4 w-4" />
              <span>
                Menampilkan ketersediaan: <strong>{tanggal}</strong> pukul{" "}
                <strong>{mulaiStr}</strong>–<strong>{selesaiStr}</strong> WIB
              </span>
            </div>
            <Link href="/motor" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
              <X className="mr-1.5 h-3.5 w-3.5" />
              Hapus Filter
            </Link>
          </CardContent>
        </Card>
      )}

      {catalog.length === 0 ? (
        <Card className="py-12 text-center">
          <CardContent className="space-y-4">
            <Bike className="text-muted-foreground mx-auto h-12 w-12 opacity-40" />
            <p className="text-muted-foreground">
              Belum ada motor tersedia. Silakan cek lagi nanti.
            </p>
            <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
              Kembali ke Beranda
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.map((group) => {
            const availableCount = availableByTipe?.get(group.tipe) ?? group.unitsCount;
            const isAvailable = availableCount > 0;

            return (
              <Card key={group.tipe} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-lg">{group.tipe}</CardTitle>
                    {hasFilter ? (
                      <Badge variant={isAvailable ? "default" : "secondary"}>
                        {availableCount}/{group.unitsCount} tersedia
                      </Badge>
                    ) : (
                      <Badge variant="secondary">{group.unitsCount} unit</Badge>
                    )}
                  </div>
                  <CardDescription className="text-xs">
                    Min. durasi {group.minDurasiJam} jam
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3">
                  <div className="space-y-1">
                    <p className="text-primary text-2xl font-bold">
                      {formatRupiah(group.hargaHarian)}
                      <span className="text-muted-foreground text-sm font-normal">/hari</span>
                    </p>
                    <p className="text-muted-foreground flex items-center gap-1 text-sm">
                      <Tag className="h-3 w-3" />
                      atau {formatRupiah(group.hargaPerJam)}/jam
                    </p>
                  </div>
                  <div className="mt-auto flex flex-col gap-2 pt-2">
                    <Link
                      href={`/booking/${group.sampleUnit.id}`}
                      className={cn(buttonVariants({ variant: "default" }), "w-full")}
                    >
                      Pesan Sekarang
                    </Link>
                    <Link
                      href={`/motor/${group.sampleUnit.slug}`}
                      className={cn(buttonVariants({ variant: "outline" }), "w-full")}
                    >
                      Lihat Detail
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
