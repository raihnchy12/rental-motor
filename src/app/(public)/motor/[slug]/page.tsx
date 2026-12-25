import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Bike,
  Clock,
  Info,
  MapPin,
  ShieldCheck,
  Tag,
  ArrowLeft,
  CheckCircle2,
  Wrench,
} from "lucide-react";

import { getAllActiveSlugs, getUnitDetailBySlug } from "@/server/queries/unit";
import { resolvePolicy } from "@/lib/policy";
import { publicEnv } from "@/lib/env";
import { cn, formatRupiah } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { MotorDetailClient } from "@/components/public/MotorDetailClient";
import { JsonLd, type ProductJsonLd } from "@/components/seo/JsonLd";

// ⚡ Dynamic page — wajib `instant = false` di Next.js 16 cacheComponents
// (sama seperti booking/[unitId]/page.tsx & admin pages yang sudah bekerja).
export const instant = false;

// Prerender slug aktif saat build (opsional — fallback [] kalau DB unreachable)
export async function generateStaticParams() {
  try {
    const slugs = await getAllActiveSlugs();
    return slugs.map((slug) => ({ slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const unit = await getUnitDetailBySlug(slug);

  if (!unit || unit.deletedAt !== null) {
    return {
      title: "Motor tidak ditemukan",
      robots: { index: false, follow: false },
    };
  }

  const title = `${unit.tipe} - ${unit.platNomor}`;
  const description = `Sewa ${unit.tipe} (${unit.platNomor}) di Yogyakarta. Harga transparan, ketersediaan real-time.`;
  const canonicalUrl = `${publicEnv.NEXT_PUBLIC_BASE_URL}/motor/${slug}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      url: canonicalUrl,
      title: `${title} | Rental Motor Yogyakarta`,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | Rental Motor Yogyakarta`,
      description,
    },
  };
}

export default async function MotorDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const unit = await getUnitDetailBySlug(slug);

  // 404 kalau tidak ada atau sudah di-soft-delete
  if (!unit || unit.deletedAt !== null) {
    notFound();
  }

  const policy = await resolvePolicy({ id: unit.id, tipe: unit.tipe });
  const isMaintenance = unit.status === "MAINTENANCE";

  const productJsonLd: ProductJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${unit.tipe} - ${unit.platNomor}`,
    description: `Sewa ${unit.tipe} (${unit.platNomor}) di Yogyakarta. Harga transparan, ketersediaan real-time.`,
    brand: {
      "@type": "Brand",
      name: unit.tipe.split(" ")[0] || unit.tipe,
    },
    offers: {
      "@type": "Offer",
      price: policy.hargaHarian,
      priceCurrency: "IDR",
      availability: isMaintenance ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
      url: `${publicEnv.NEXT_PUBLIC_BASE_URL}/motor/${unit.slug}`,
    },
  };

  return (
    <main className="container mx-auto max-w-5xl space-y-6 px-4 py-8 md:py-12">
      <JsonLd data={productJsonLd} />
      <Link
        href="/motor"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-8 self-start")}
      >
        <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
        Kembali ke Katalog
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{unit.tipe}</h1>
          <p className="text-muted-foreground mt-1 flex items-center gap-2 font-mono text-sm">
            <MapPin className="h-3.5 w-3.5" />
            {unit.platNomor}
          </p>
        </div>
        {isMaintenance ? (
          <Badge variant="destructive">
            <Wrench className="mr-1 h-3 w-3" />
            Sedang Maintenance
          </Badge>
        ) : (
          <Badge
            variant="default"
            className="bg-green-100 text-green-900 dark:bg-green-900/30 dark:text-green-200"
          >
            <CheckCircle2 className="mr-1 h-3 w-3" />
            Tersedia
          </Badge>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Info lengkap */}
        <div className="space-y-4 lg:col-span-2">
          {/* Harga */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Tag className="h-4 w-4" /> Harga Sewa
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="bg-muted/50 rounded-lg border p-4">
                  <p className="text-muted-foreground text-xs">Per Jam</p>
                  <p className="mt-1 text-2xl font-bold">{formatRupiah(policy.hargaPerJam)}</p>
                </div>
                <div className="bg-primary/5 border-primary/20 rounded-lg border p-4">
                  <p className="text-muted-foreground text-xs">Per Hari</p>
                  <p className="text-primary mt-1 text-2xl font-bold">
                    {formatRupiah(policy.hargaHarian)}
                  </p>
                </div>
              </div>
              <div className="text-muted-foreground flex flex-wrap gap-4 text-xs">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3 w-3" />
                  Min. durasi {policy.minDurasiJam} jam
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3 w-3" />
                  Jam operasional {policy.jamBuka}–{policy.jamTutup} WIB
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Buffer & Deposit */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="h-4 w-4" /> Aturan Buffer & Deposit
              </CardTitle>
              <CardDescription className="text-xs">
                Informasi penting sebelum Anda booking
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableBody>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Buffer Reguler</TableCell>
                    <TableCell className="text-right font-medium">
                      {policy.bufferJam} jam setelah sewa
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Buffer Antar-Jemput</TableCell>
                    <TableCell className="text-right font-medium">
                      {policy.bufferAntarJemput} jam setelah sewa
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Deposit (dikembalikan)</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatRupiah(policy.depositNominal)}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-muted-foreground">Maks. durasi</TableCell>
                    <TableCell className="text-right font-medium">
                      {policy.maxDurasiHari} hari
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Syarat singkat */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4" /> Syarat Sewa
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                  <span>KTP asli (diverifikasi saat pengambilan)</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                  <span>SIM C asli yang masih berlaku</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                  <span>DP (uang muka) dibayar untuk mengunci slot Anda</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Pengambilan & pengembalian di jam operasional {policy.jamBuka}–{policy.jamTutup}{" "}
                    WIB
                    {policy.biayaLuarJam > 0 && (
                      <> (di luar jam dikenakan {formatRupiah(policy.biayaLuarJam)})</>
                    )}
                  </span>
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>

        {/* Right: Kalender + CTA (client) */}
        <div className="lg:col-span-1">
          <Card className="lg:sticky lg:top-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Bike className="h-4 w-4" /> Cek Ketersediaan
              </CardTitle>
              <CardDescription className="text-xs">
                Pilih tanggal untuk melihat kapan motor tersedia
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <MotorDetailClient unitId={unit.id} isAvailable={!isMaintenance} />
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
