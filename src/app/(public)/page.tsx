import type { Metadata } from "next";
import Link from "next/link";
import { cacheLife } from "next/cache";
import { Bike, Clock, Tag } from "lucide-react";

import { listCatalog } from "@/server/queries/unit";
import { prisma } from "@/lib/prisma";
import { publicEnv } from "@/lib/env";
import { cn, formatRupiah } from "@/lib/utils";
import { JsonLd, type LocalBusinessJsonLd } from "@/components/seo/JsonLd";
import { QuickAvailabilityForm } from "@/components/public/QuickAvailabilityForm";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const baseUrl = publicEnv.NEXT_PUBLIC_BASE_URL;

export const metadata: Metadata = {
  title: {
    absolute: "Rental Motor Yogyakarta — Sewa Motor Mudah & Terpercaya",
  },
  description:
    "Sewa motor di Yogyakarta dengan harga transparan dan ketersediaan real-time. Pilih unit matic hingga sport sesuai kebutuhan perjalanan Anda.",
  alternates: {
    canonical: baseUrl,
  },
  openGraph: {
    type: "website",
    url: baseUrl,
    title: "Rental Motor Yogyakarta — Sewa Motor Mudah & Terpercaya",
    description: "Sewa motor di Yogyakarta dengan harga transparan dan ketersediaan real-time.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Rental Motor Yogyakarta — Sewa Motor Mudah & Terpercaya",
    description: "Sewa motor di Yogyakarta dengan harga transparan dan ketersediaan real-time.",
  },
};

// ⚡ Next.js 16 + cacheComponents: `export const revalidate = 60` sudah
// tidak didukung (build error). Penggantinya: directive `"use cache"`
// + `cacheLife()` di dalam komponen (setara ISR 60 detik).
export default async function PublicLandingPage() {
  "use cache";
  // Setara `export const revalidate = 60`:
  // - revalidate: 60s → regen di background tiap 60 detik
  // - stale/expire yang tidak diisi mewarisi nilai default profile
  cacheLife({ revalidate: 60 });

  const [catalog, waSetting] = await Promise.all([
    listCatalog(),
    prisma.systemSetting.findUnique({ where: { key: "whatsapp_number" } }).catch(() => null),
  ]);

  const telephone =
    typeof waSetting?.value === "string" && waSetting.value.trim() !== ""
      ? waSetting.value.trim()
      : undefined;

  const localBusinessJsonLd: LocalBusinessJsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: "Rental Motor Yogyakarta",
    url: baseUrl,
    ...(telephone ? { telephone } : {}),
    address: {
      "@type": "PostalAddress",
      addressLocality: "Yogyakarta",
      addressRegion: "DI Yogyakarta",
      addressCountry: "ID",
    },
    priceRange: "$$",
  };

  return (
    <main className="min-h-screen">
      <JsonLd data={localBusinessJsonLd} />
      {/* Hero Section */}
      <section className="from-primary/5 to-background border-b bg-gradient-to-b">
        <div className="container mx-auto max-w-5xl px-4 py-12 md:py-16">
          <div className="space-y-4 text-center">
            <Badge variant="outline" className="mb-2">
              <Bike className="mr-1.5 h-3 w-3" />
              Rental Motor Yogyakarta
            </Badge>
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
              Sewa Motor Mudah & Terpercaya
            </h1>
            <p className="text-muted-foreground mx-auto max-w-2xl md:text-lg">
              Pilih motor terbaik untuk perjalanan Anda di Yogyakarta. Harga transparan,
              ketersediaan real-time, tanpa drama.
            </p>
          </div>

          <Card className="mt-8 shadow-lg">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4" />
                Cek Ketersediaan Cepat
              </CardTitle>
              <CardDescription className="text-xs">
                Pilih tanggal & jam, kami tampilkan motor yang siap disewa.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <QuickAvailabilityForm />
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Catalog Section */}
      <section className="container mx-auto max-w-5xl px-4 py-12">
        <div className="mb-8">
          <h2 className="text-2xl font-bold">Pilihan Motor</h2>
          <p className="text-muted-foreground mt-1">
            {catalog.length > 0
              ? `${catalog.length} tipe motor tersedia`
              : "Belum ada motor tersedia saat ini"}
          </p>
        </div>

        {catalog.length === 0 ? (
          <Card className="py-12 text-center">
            <CardContent>
              <Bike className="text-muted-foreground mx-auto h-12 w-12 opacity-40" />
              <p className="text-muted-foreground mt-4">
                Belum ada motor tersedia. Silakan cek lagi nanti.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.map((group) => (
              <Card key={group.tipe} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-lg">{group.tipe}</CardTitle>
                    <Badge variant="secondary">{group.unitsCount} unit</Badge>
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
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
