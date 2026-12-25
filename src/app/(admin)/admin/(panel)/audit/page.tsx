import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { formatWIB, cn } from "@/lib/utils";
import { listAuditLogs, AUDIT_ACTIONS } from "@/server/queries/audit";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AuditDiff } from "@/components/admin/AuditDiff";
import { Eye } from "lucide-react";

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await auth();

  // PROTEKSI PAGE: STAFF langsung dilempar ke dashboard sebelum query dipanggil
  if (session?.user.role !== "OWNER") {
    redirect("/admin/dashboard");
  }

  const params = await searchParams;
  const action = typeof params.action === "string" ? params.action : "";
  const entityId = typeof params.entityId === "string" ? params.entityId : "";
  const dateFrom = typeof params.dateFrom === "string" ? params.dateFrom : "";
  const dateTo = typeof params.dateTo === "string" ? params.dateTo : "";
  const page = typeof params.page === "string" ? parseInt(params.page) : 1;

  const {
    items,
    total,
    page: currentPage,
    pageCount,
  } = await listAuditLogs({
    action,
    entityId,
    dateFrom,
    dateTo,
    page,
  });

  const createPageUrl = (newPage: number) => {
    const search = new URLSearchParams();
    if (action) search.set("action", action);
    if (entityId) search.set("entityId", entityId);
    if (dateFrom) search.set("dateFrom", dateFrom);
    if (dateTo) search.set("dateTo", dateTo);
    search.set("page", newPage.toString());
    return `/admin/audit?${search.toString()}`;
  };

  // ... (sisa kode UI Table & Pagination sama persis seperti AUDIT-002) ...
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Audit Log</h1>
          <p className="text-muted-foreground text-sm">
            Total {total} aktivitas tercatat di sistem.
          </p>
        </div>
      </div>

      {/* FORM FILTER */}
      <form
        action="/admin/audit"
        method="GET"
        className="bg-muted/20 flex flex-wrap items-end gap-4 rounded-lg border p-4"
      >
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Aksi</label>
          <select
            name="action"
            defaultValue={action}
            className="border-input bg-background h-8 w-48 rounded-lg border px-2.5 text-sm outline-none"
          >
            <option value="">Semua Aksi</option>
            {AUDIT_ACTIONS.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">ID Entitas</label>
          <Input
            name="entityId"
            placeholder="Cari ID..."
            defaultValue={entityId}
            className="w-48"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Dari (WIB)</label>
          <Input type="date" name="dateFrom" defaultValue={dateFrom} className="w-40" />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Sampai (WIB)</label>
          <Input type="date" name="dateTo" defaultValue={dateTo} className="w-40" />
        </div>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        {(action || entityId || dateFrom || dateTo) && (
          <Link href="/admin/audit" className={cn(buttonVariants({ variant: "ghost" }), "h-8")}>
            Reset
          </Link>
        )}
      </form>

      {/* TABEL DATA */}
      <div className="bg-card rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Waktu (WIB)</TableHead>
              <TableHead>Aktor</TableHead>
              <TableHead>Aksi</TableHead>
              <TableHead>ID Entitas</TableHead>
              <TableHead className="text-right">Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground h-32 text-center">
                  Tidak ada log aktivitas.
                </TableCell>
              </TableRow>
            ) : (
              items.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="text-sm whitespace-nowrap">
                    {formatWIB(log.createdAt)}
                  </TableCell>
                  <TableCell className="text-sm font-medium">{log.actorName}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-xs">
                      {log.action}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {log.entityId}
                  </TableCell>
                  <TableCell className="text-right">
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-8 px-2">
                          <Eye className="mr-1.5 h-3.5 w-3.5" /> Lihat
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-3xl">
                        <DialogHeader>
                          <DialogTitle>Detail Perubahan</DialogTitle>
                          <DialogDescription>
                            Aksi: {log.action} oleh {log.actorName}
                          </DialogDescription>
                        </DialogHeader>
                        <AuditDiff before={log.before} after={log.after} />
                      </DialogContent>
                    </Dialog>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* PAGINATION */}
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
