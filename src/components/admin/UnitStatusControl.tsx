"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RefreshCw, AlertTriangle } from "lucide-react";

import type { UnitStatusValue } from "@/lib/zod-schemas";
import { setUnitStatus } from "@/server/actions/unit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Memetakan kode error `setUnitStatus` ke pesan yang jelas untuk pengguna.
 */
export function mapUnitStatusError(errorCode: string, bookings?: string[]): string {
  switch (errorCode) {
    case "STATUS_OTOMATIS":
      return "Status RENTED hanya dapat diubah otomatis oleh proses serah-terima/pengembalian.";
    case "ADA_BOOKING_AKTIF": {
      const list = bookings?.length ? ` (${bookings.join(", ")})` : "";
      return `Tidak dapat mengubah ke MAINTENANCE karena ada booking aktif/terlambat${list}.`;
    }
    case "UNIT_TIDAK_DITEMUKAN":
      return "Unit motor tidak ditemukan atau sudah dihapus.";
    case "FORBIDDEN":
    case "UNAUTHORIZED":
      return "Anda tidak memiliki akses untuk mengubah status unit.";
    case "INVALID_INPUT":
      return "Permintaan perubahan status tidak valid.";
    default:
      return "Gagal mengubah status unit. Silakan coba lagi.";
  }
}

interface PendingForceConfirmation {
  targetStatus: UnitStatusValue;
  bookings: string[];
}

interface UnitStatusControlProps {
  unitId: string;
  platNomor: string;
  currentStatus: UnitStatusValue;
  initialConfirm?: PendingForceConfirmation | null;
}

export function UnitStatusControl({
  unitId,
  platNomor,
  currentStatus,
  initialConfirm = null,
}: UnitStatusControlProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingForceConfirmation | null>(
    initialConfirm
  );
  const [inlineError, setInlineError] = useState<string | null>(null);

  const isRented = currentStatus === "RENTED";

  async function handleStatusChange(targetStatus: UnitStatusValue, force = false) {
    setInlineError(null);
    setIsLoading(true);

    try {
      const result = await setUnitStatus(unitId, targetStatus, force ? { force: true } : undefined);

      if (!result.ok) {
        if (result.error === "ADA_BOOKING_MENDATANG") {
          setPendingConfirm({
            targetStatus,
            bookings: result.bookings ?? [],
          });
          return;
        }

        const message = mapUnitStatusError(
          result.error,
          "bookings" in result ? result.bookings : undefined
        );
        setInlineError(message);
        toast.error(message);
        return;
      }

      setPendingConfirm(null);
      toast.success(`Status unit ${platNomor} berhasil diubah menjadi ${targetStatus}.`);
      router.refresh();
    } catch (error) {
      const message = "Terjadi kesalahan sistem saat mengubah status unit.";
      setInlineError(message);
      toast.error(message);
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={isLoading || isRented}
            title={
              isRented
                ? "Status RENTED dikelola otomatis oleh proses transaksi sewa"
                : `Ubah status unit ${platNomor}`
            }
          >
            {isLoading ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            )}
            {isRented ? "Otomatis (Rented)" : "Ubah Status"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={isLoading || currentStatus === "READY"}
            onSelect={() => handleStatusChange("READY")}
          >
            Set READY
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isLoading || currentStatus === "MAINTENANCE"}
            onSelect={() => handleStatusChange("MAINTENANCE")}
          >
            Set MAINTENANCE
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={Boolean(pendingConfirm)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !isLoading) {
            setPendingConfirm(null);
            setInlineError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="text-destructive h-5 w-5" />
              Konfirmasi Ubah Status ke MAINTENANCE
            </DialogTitle>
            <DialogDescription>
              Unit <span className="font-semibold">{platNomor}</span> memiliki{" "}
              {pendingConfirm?.bookings.length ?? 0} booking mendatang berstatus CONFIRMED/PENDING:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {pendingConfirm && pendingConfirm.bookings.length > 0 && (
              <ul className="bg-muted/50 flex flex-wrap gap-2 rounded-md border p-3">
                {pendingConfirm.bookings.map((kode) => (
                  <li key={kode}>
                    <Badge variant="outline" className="font-mono text-xs">
                      {kode}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-muted-foreground text-sm">
              Jika Anda melanjutkan, unit tidak akan tersedia untuk jadwal tersebut. Pastikan
              booking di atas sudah dikoordinasikan atau dijadwalkan ulang.
            </p>

            {inlineError && (
              <div
                role="alert"
                className="border-destructive/50 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm"
              >
                {inlineError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isLoading}
                onClick={() => {
                  setPendingConfirm(null);
                  setInlineError(null);
                }}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isLoading}
                onClick={() => {
                  if (pendingConfirm) {
                    void handleStatusChange(pendingConfirm.targetStatus, true);
                  }
                }}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memproses...
                  </>
                ) : (
                  "Tetap Ubah ke MAINTENANCE"
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
