"use client";

import { useState } from "react";
import { diffObjects } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface AuditDiffProps {
  before: unknown;
  after: unknown;
}

function formatValue(v: unknown): string {
  if (v === undefined || v === null) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export function AuditDiff({ before, after }: AuditDiffProps) {
  const [showRaw, setShowRaw] = useState(false);

  // Gunakan diffObjects dari utils dengan ignore: [] agar semua field yang berubah terlihat
  const diffs = diffObjects(
    before as Record<string, unknown> | null,
    after as Record<string, unknown> | null,
    { ignore: [] }
  );

  if (showRaw) {
    return (
      <div className="space-y-2">
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setShowRaw(false)}>
            Kembali ke Tabel
          </Button>
        </div>
        <pre className="bg-muted max-h-[400px] overflow-auto rounded-md p-4 text-xs">
          {JSON.stringify({ before, after }, null, 2)}
        </pre>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => setShowRaw(true)}>
          Lihat JSON Mentah
        </Button>
      </div>
      <div className="max-h-[400px] overflow-auto rounded-md border">
        <Table>
          <TableHeader className="bg-muted/50 sticky top-0">
            <TableRow>
              <TableHead className="w-1/3">Field</TableHead>
              <TableHead>Sebelum</TableHead>
              <TableHead>Sesudah</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {diffs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-muted-foreground h-20 text-center">
                  Tidak ada perubahan data.
                </TableCell>
              </TableRow>
            ) : (
              diffs.map((d) => (
                <TableRow key={d.field}>
                  <TableCell className="font-mono text-xs font-semibold">{d.field}</TableCell>
                  <TableCell className="text-destructive text-xs break-all">
                    {formatValue(d.dari)}
                  </TableCell>
                  <TableCell className="text-xs break-all text-green-600">
                    {formatValue(d.ke)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
