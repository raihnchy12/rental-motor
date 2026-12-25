"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, CalendarOff, Trash2 } from "lucide-react";
import { Blackout } from "@prisma/client";

import { blackoutSchema, type BlackoutFormValues } from "@/lib/zod-schemas";
import { upsertBlackout, deleteBlackout, getBlackouts } from "@/server/actions/unit";
import { formatWIB } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function BlackoutSheet({ unitId, platNomor }: { unitId: string; platNomor: string }) {
  const [open, setOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [list, setList] = useState<Blackout[]>([]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<BlackoutFormValues>({
    resolver: zodResolver(blackoutSchema),
    defaultValues: { unitId, mulai: "", selesai: "", alasan: "" },
  });

  // Fetch data saat sheet dibuka (diperbaiki agar tidak melanggar aturan react-hooks/set-state-in-effect)
  useEffect(() => {
    if (!open) return;
    let isMounted = true;

    async function fetchData() {
      setIsFetching(true);
      const res = await getBlackouts(unitId);
      if (isMounted) {
        if (res.ok && res.data) setList(res.data);
        setIsFetching(false);
      }
    }

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [open, unitId]);

  async function onSubmit(data: BlackoutFormValues) {
    setIsLoading(true);
    const result = await upsertBlackout(data);

    if (result.ok) {
      toast.success("Blackout berhasil disimpan");
      reset({ unitId, mulai: "", selesai: "", alasan: "" });
      const refresh = await getBlackouts(unitId);
      if (refresh.ok && refresh.data) setList(refresh.data);
    } else {
      if (result.error === "BENTROK_BLACKOUT") {
        toast.error("Gagal Menyimpan", {
          description:
            "Jadwal ini tumpang tindih (beririsan) dengan jadwal blackout lain yang sudah ada.",
          duration: 5000,
        });
      } else if (result.error === "BENTROK_BOOKING") {
        const listKode = "bookings" in result && result.bookings ? result.bookings.join(", ") : "";
        toast.error("Gagal Menyimpan", {
          description: `Tidak bisa mem-blackout tanggal ini karena ada booking aktif/mendatang: ${listKode}`,
          duration: 7000,
        });
      } else if (result.error === "INVALID_INPUT") {
        toast.error("Gagal Menyimpan", { description: "Periksa kembali isian form Anda." });
      } else {
        toast.error("Gagal menyimpan blackout");
      }
    }
    setIsLoading(false);
  }

  async function handleDelete(id: string) {
    const result = await deleteBlackout(id);
    if (result.ok) {
      toast.success("Blackout dihapus");
      setList((prev) => prev.filter((b) => b.id !== id));
    } else {
      toast.error("Gagal menghapus");
    }
  }

  const now = new Date();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          <CalendarOff className="mr-2 h-4 w-4" /> Blackout
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="mb-6">
          <SheetTitle>Kelola Blackout</SheetTitle>
          <SheetDescription>
            Unit: <span className="font-bold">{platNomor}</span>. Blokir tanggal agar tidak bisa
            disewa.
          </SheetDescription>
        </SheetHeader>

        {/* Form Tambah */}
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="bg-muted/30 mb-8 space-y-4 rounded-lg border p-4"
        >
          <div className="space-y-2">
            <Label>Mulai (WIB)</Label>
            <Input type="datetime-local" {...register("mulai")} />
            {errors.mulai && <p className="text-destructive text-xs">{errors.mulai.message}</p>}
          </div>
          <div className="space-y-2">
            <Label>Selesai (WIB)</Label>
            <Input type="datetime-local" {...register("selesai")} />
            {errors.selesai && <p className="text-destructive text-xs">{errors.selesai.message}</p>}
          </div>
          <div className="space-y-2">
            <Label>Alasan</Label>
            <Input placeholder="Cth: Servis rutin, dipakai owner..." {...register("alasan")} />
            {errors.alasan && <p className="text-destructive text-xs">{errors.alasan.message}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Tambah Blackout
          </Button>
        </form>

        {/* Daftar Blackout */}
        <div>
          <h3 className="mb-3 text-sm font-semibold">Daftar Blackout</h3>
          {isFetching ? (
            <p className="text-muted-foreground text-sm">Memuat data...</p>
          ) : list.length === 0 ? (
            <p className="text-muted-foreground text-sm">Belum ada jadwal blackout.</p>
          ) : (
            <div className="space-y-3">
              {list.map((b) => {
                const isPast = new Date(b.mulai) < now;
                return (
                  <div
                    key={b.id}
                    className="flex items-start justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">{b.alasan}</p>
                      <p className="text-muted-foreground mt-1 text-xs">
                        {formatWIB(b.mulai)} &rarr; {formatWIB(b.selesai)}
                      </p>
                    </div>
                    {!isPast && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:bg-destructive/10 h-8 w-8"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Hapus Blackout?</AlertDialogTitle>
                            {/* Tanda kutip di-escape dengan &quot; */}
                            <AlertDialogDescription>
                              Blackout untuk alasan &quot;{b.alasan}&quot; akan dihapus dan unit
                              bisa disewa pada tanggal tersebut.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Batal</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDelete(b.id)}
                              className="bg-destructive text-destructive-foreground"
                            >
                              Hapus
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
