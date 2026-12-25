"use client";

import { useState } from "react";
import { Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { softDeleteUnit } from "@/server/actions/unit";

export function DeleteUnitButton({ unitId, platNomor }: { unitId: string; platNomor: string }) {
  const [open, setOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  async function handleDelete() {
    setIsLoading(true);
    try {
      const result = await softDeleteUnit(unitId);

      if (!result.ok) {
        if (result.error === "ADA_BOOKING_AKTIF") {
          toast.error("Gagal Menghapus", {
            description: `Unit ini memiliki booking aktif/mendatang (${result.bookings?.join(", ")}). Selesaikan atau batalkan booking terlebih dahulu.`,
            duration: 5000,
          });
        } else {
          toast.error("Anda tidak memiliki akses atau terjadi kesalahan sistem.");
        }
        return;
      }

      toast.success(`Unit ${platNomor} berhasil dihapus.`);
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Terjadi kesalahan sistem.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive" size="sm" className="px-2">
          <Trash2 className="h-4 w-4" />
          <span className="sr-only">Hapus Unit</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Hapus Unit {platNomor}?</DialogTitle>
          <DialogDescription>
            Unit tidak akan benar-benar dihapus dari database (untuk menjaga riwayat sewa),
            melainkan hanya disembunyikan dari daftar aktif.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isLoading}>
            Batal
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={isLoading}>
            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Ya, Hapus Unit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
