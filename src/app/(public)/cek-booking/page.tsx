import type { Metadata } from "next";

import { publicEnv } from "@/lib/env";
import { CekBookingForm } from "@/components/public/CekBookingForm";

const baseUrl = publicEnv.NEXT_PUBLIC_BASE_URL;

export function generateMetadata(): Metadata {
  const title = "Cek Status Booking";
  const description = "Cek status booking rental motor Anda dengan kode booking dan nomor HP.";
  const canonicalUrl = `${baseUrl}/cek-booking`;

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

export default function CekBookingPage() {
  return (
    <main className="container mx-auto max-w-xl space-y-6 px-4 py-8 md:py-12">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Cek Status Booking</h1>
        <p className="text-muted-foreground text-sm">
          Masukkan kode booking dan nomor HP yang Anda gunakan saat booking.
        </p>
      </div>

      <CekBookingForm />
    </main>
  );
}
