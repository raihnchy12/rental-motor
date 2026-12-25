"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

/**
 * Form quick check ketersediaan di beranda.
 * Submit → navigate ke `/motor?tanggal=...&mulai=...&selesai=...`.
 * Katalog akan filter unit berdasarkan availability di range tersebut.
 */
export function QuickAvailabilityForm() {
  const router = useRouter();

  // Lazy init → hindari `new Date()` di render (ESLint purity)
  const [minDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [tanggal, setTanggal] = useState(minDate);
  const [jamMulai, setJamMulai] = useState("08:00");
  const [jamSelesai, setJamSelesai] = useState("12:00");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tanggal) {
      toast.error("Pilih tanggal terlebih dahulu");
      return;
    }
    if (jamSelesai <= jamMulai) {
      toast.error("Jam selesai harus lebih lambat dari jam mulai");
      return;
    }
    const params = new URLSearchParams({
      tanggal,
      mulai: jamMulai,
      selesai: jamSelesai,
    });
    router.push(`/motor?${params.toString()}`);
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 md:items-end">
      <div className="space-y-1.5">
        <Label htmlFor="quick-tanggal" className="text-xs">
          Tanggal
        </Label>
        <Input
          id="quick-tanggal"
          type="date"
          value={tanggal}
          onChange={(e) => setTanggal(e.target.value)}
          min={minDate}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="quick-mulai" className="text-xs">
          Jam Mulai (WIB)
        </Label>
        <Input
          id="quick-mulai"
          type="time"
          value={jamMulai}
          onChange={(e) => setJamMulai(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="quick-selesai" className="text-xs">
          Jam Selesai (WIB)
        </Label>
        <Input
          id="quick-selesai"
          type="time"
          value={jamSelesai}
          onChange={(e) => setJamSelesai(e.target.value)}
          required
        />
      </div>
      <Button type="submit" className="w-full">
        <Search className="mr-2 h-4 w-4" />
        Cek Ketersediaan
      </Button>
    </form>
  );
}
