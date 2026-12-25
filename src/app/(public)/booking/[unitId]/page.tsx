import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { resolvePolicy } from "@/lib/policy";
import { BookingCalendarDemo } from "./booking-calendar-demo";

export const instant = false;

export const metadata: Metadata = {
  title: "Booking Motor",
  description: "Formulir pemesanan rental motor Yogyakarta.",
  robots: { index: false, follow: false },
};

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ unitId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { unitId } = await params;
  const sp = await searchParams;

  const unit = await prisma.unit.findUnique({
    where: { id: unitId },
    select: {
      id: true,
      platNomor: true,
      tipe: true,
      slug: true,
      deletedAt: true,
    },
  });

  if (!unit || unit.deletedAt !== null) {
    notFound();
  }

  const policy = await resolvePolicy({ id: unit.id, tipe: unit.tipe });

  // ⚡ CAT-002: pre-fill tanggal dari halaman detail motor
  const initialMulai = typeof sp.mulai === "string" ? sp.mulai : null;
  const initialSelesai = typeof sp.selesai === "string" ? sp.selesai : null;

  return (
    <main className="container mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Pilih Tanggal & Jam Sewa</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Unit: <span className="font-mono">{unit.platNomor}</span> ({unit.tipe})
        </p>
        <p className="text-muted-foreground mt-1 text-xs">
          Jam Operasional: {policy.jamBuka} - {policy.jamTutup} WIB
        </p>
      </div>

      <BookingCalendarDemo
        unitId={unit.id}
        unitLabel={`${unit.platNomor} (${unit.tipe})`}
        policy={policy}
        dpPersen={30}
        initialMulai={initialMulai}
        initialSelesai={initialSelesai}
      />
    </main>
  );
}
