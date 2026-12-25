import { DeleteUnitButton } from "@/components/admin/DeleteUnitButton";
import { listUnits, getUniqueUnitTypes } from "@/server/queries/unit";
import { BlackoutSheet } from "@/components/admin/BlackoutSheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { UnitFormDialog } from "@/components/admin/UnitFormDialog";
import { UnitStatusControl } from "@/components/admin/UnitStatusControl";

function getStatusBadgeVariant(status: string) {
  switch (status) {
    case "READY":
      return "default";
    case "RENTED":
      return "secondary";
    case "MAINTENANCE":
      return "destructive";
    default:
      return "outline";
  }
}

export default async function AdminArmadaPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const status = typeof params.status === "string" ? params.status : "";
  const tipe = typeof params.tipe === "string" ? params.tipe : "";
  const page = typeof params.page === "string" ? params.page : "1";

  const { items, total, page: currentPage, pageCount } = await listUnits({ status, tipe, q, page });
  const uniqueTypes = await getUniqueUnitTypes();

  const createPageUrl = (newPage: number) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (status) search.set("status", status);
    if (tipe) search.set("tipe", tipe);
    search.set("page", newPage.toString());
    return `/admin/armada?${search.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Manajemen Armada</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Total {total} unit terdaftar di sistem.
          </p>
        </div>
        {/* Ganti tombol statis dengan Komponen Dialog */}
        <UnitFormDialog mode="create" />
      </div>

      <form
        action="/admin/armada"
        method="GET"
        className="bg-muted/20 flex flex-wrap items-end gap-4 rounded-lg border p-4"
      >
        <div className="space-y-1.5">
          <label htmlFor="q" className="text-sm font-medium">
            Cari Plat / Tipe / Slug
          </label>
          <Input
            id="q"
            name="q"
            placeholder="Cari plat nomor..."
            defaultValue={q}
            className="w-64"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="status" className="text-sm font-medium">
            Status
          </label>
          <select
            id="status"
            name="status"
            defaultValue={status}
            className="border-input bg-background focus-visible:ring-ring/50 h-8 w-40 rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"
          >
            <option value="">Semua Status</option>
            <option value="READY">READY</option>
            <option value="RENTED">RENTED</option>
            <option value="MAINTENANCE">MAINTENANCE</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tipe" className="text-sm font-medium">
            Tipe Motor
          </label>
          <select
            id="tipe"
            name="tipe"
            defaultValue={tipe}
            className="border-input bg-background focus-visible:ring-ring/50 h-8 w-40 rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"
          >
            <option value="">Semua Tipe</option>
            {uniqueTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <Button type="submit" variant="secondary">
          Terapkan Filter
        </Button>
        {(q || status || tipe) && (
          <Link href="/admin/armada" className={cn(buttonVariants({ variant: "ghost" }), "h-8")}>
            Reset
          </Link>
        )}
      </form>

      <div className="bg-card rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Plat Nomor</TableHead>
              <TableHead>Tipe</TableHead>
              <TableHead>Slug</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground h-32 text-center">
                  Tidak ada unit motor yang ditemukan.
                </TableCell>
              </TableRow>
            ) : (
              items.map((unit) => (
                <TableRow key={unit.id}>
                  <TableCell className="font-medium">{unit.platNomor}</TableCell>
                  <TableCell>{unit.tipe}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">{unit.slug}</TableCell>
                  <TableCell>
                    <Badge variant={getStatusBadgeVariant(unit.status)}>{unit.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <UnitStatusControl
                        unitId={unit.id}
                        platNomor={unit.platNomor}
                        currentStatus={unit.status}
                      />

                      <BlackoutSheet unitId={unit.id} platNomor={unit.platNomor} />

                      <UnitFormDialog
                        mode="edit"
                        initialData={{
                          id: unit.id,
                          platNomor: unit.platNomor,
                          tipe: unit.tipe,
                          slug: unit.slug,
                        }}
                      />
                      {/* Tombol Delete ditambahkan di sini */}
                      <DeleteUnitButton unitId={unit.id} platNomor={unit.platNomor} />
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-sm">
            Halaman {currentPage} dari {pageCount}
          </p>
          <div className="flex gap-2">
            <Link
              href={createPageUrl(currentPage - 1)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                currentPage <= 1 && "pointer-events-none opacity-50"
              )}
            >
              Sebelumnya
            </Link>
            <Link
              href={createPageUrl(currentPage + 1)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                currentPage >= pageCount && "pointer-events-none opacity-50"
              )}
            >
              Berikutnya
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
