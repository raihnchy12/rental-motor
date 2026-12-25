"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";

import { slugify } from "@/lib/utils";
import { unitSchema, type UnitFormValues } from "@/lib/zod-schemas";
import { upsertUnit } from "@/server/actions/unit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export interface MappedServerError {
  field?: "platNomor" | "slug";
  message: string;
}

/**
 * Memetakan kode error dari `upsertUnit` ke pesan UI dan target field (bila relevan).
 */
export function mapUpsertUnitError(errorCode: string): MappedServerError {
  switch (errorCode) {
    case "PLAT_SUDAH_ADA":
      return {
        field: "platNomor",
        message: "Plat nomor sudah terdaftar di sistem.",
      };
    case "SLUG_SUDAH_ADA":
      return {
        field: "slug",
        message: "Slug sudah digunakan, silakan ubah Tipe atau Plat.",
      };
    case "DATA_SUDAH_ADA":
      return {
        message: "Plat nomor atau slug sudah terdaftar di sistem.",
      };
    case "UNIT_TIDAK_DITEMUKAN":
      return {
        message: "Unit motor tidak ditemukan atau sudah dihapus.",
      };
    case "FORBIDDEN":
    case "UNAUTHORIZED":
      return {
        message: "Anda tidak memiliki akses untuk tindakan ini.",
      };
    case "INVALID_INPUT":
      return {
        message: "Data yang dikirim tidak valid. Periksa kembali isian Anda.",
      };
    default:
      return {
        message: "Gagal menyimpan data. Periksa kembali isian Anda.",
      };
  }
}

interface UnitFormDialogProps {
  mode: "create" | "edit";
  initialData?: UnitFormValues;
  defaultOpen?: boolean;
}

export function UnitFormDialog({ mode, initialData, defaultOpen = false }: UnitFormDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [isLoading, setIsLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSlugManual, setIsSlugManual] = useState(mode === "edit" && Boolean(initialData?.slug));

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    setError,
    reset,
    formState: { errors },
  } = useForm<UnitFormValues>({
    resolver: zodResolver(unitSchema),
    defaultValues: initialData || {
      platNomor: "",
      tipe: "",
      slug: "",
    },
  });

  function syncAutoSlug() {
    if (isSlugManual) return;
    const [currentTipe, currentPlat] = getValues(["tipe", "platNomor"]);
    const combined = [currentTipe?.trim(), currentPlat?.trim()].filter(Boolean).join("-");
    const generatedSlug = combined ? slugify(combined) : "";
    setValue("slug", generatedSlug, { shouldValidate: Boolean(generatedSlug) });
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    setServerError(null);
    if (nextOpen && mode === "edit" && initialData) {
      reset(initialData);
      setIsSlugManual(Boolean(initialData.slug));
    }
  }

  async function onSubmit(data: UnitFormValues) {
    setServerError(null);
    setIsLoading(true);

    try {
      const result = await upsertUnit(data);

      if (!result.ok) {
        const mapped = mapUpsertUnitError(result.error);
        if (mapped.field) {
          setError(mapped.field, { type: "server", message: mapped.message });
        }
        setServerError(mapped.message);
        toast.error(mapped.message);
        return;
      }

      toast.success(`Unit berhasil ${mode === "create" ? "ditambahkan" : "diperbarui"}`);
      setOpen(false);

      // Reset form hanya saat mode create
      if (mode === "create") {
        reset({ platNomor: "", tipe: "", slug: "" });
        setIsSlugManual(false);
      }

      router.refresh(); // Refresh data tabel
    } catch (error) {
      const message = "Terjadi kesalahan sistem.";
      setServerError(message);
      toast.error(message);
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  }

  const platField = register("platNomor", {
    onChange: () => syncAutoSlug(),
  });
  const tipeField = register("tipe", {
    onChange: () => syncAutoSlug(),
  });
  const slugField = register("slug", {
    onChange: (event) => {
      setIsSlugManual(event.target.value.trim().length > 0);
    },
  });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {mode === "create" ? (
          <Button>+ Tambah Unit</Button>
        ) : (
          <Button variant="outline" size="sm">
            <Pencil className="mr-2 h-4 w-4" /> Edit
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Tambah Unit Motor" : "Edit Unit Motor"}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Masukkan detail motor baru yang akan disewakan."
              : "Ubah detail informasi motor."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError && (
            <div
              role="alert"
              className="border-destructive/50 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm"
            >
              {serverError}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="platNomor">Plat Nomor</Label>
            <Input
              id="platNomor"
              placeholder="Contoh: AB 1234 CD"
              disabled={isLoading}
              {...platField}
            />
            {errors.platNomor && (
              <p className="text-destructive text-sm">{errors.platNomor.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="tipe">Tipe Motor</Label>
            <Input
              id="tipe"
              placeholder="Contoh: Matic 125cc"
              disabled={isLoading}
              {...tipeField}
            />
            {errors.tipe && <p className="text-destructive text-sm">{errors.tipe.message}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="slug">
              Slug URL <span className="text-muted-foreground font-normal">(Otomatis)</span>
            </Label>
            <Input
              id="slug"
              placeholder="matic-125cc-ab-1234-cd"
              disabled={isLoading}
              {...slugField}
            />
            {errors.slug && <p className="text-destructive text-sm">{errors.slug.message}</p>}
          </div>

          <div className="flex justify-end pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              className="mr-2"
            >
              Batal
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Menyimpan...
                </>
              ) : (
                "Simpan"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
