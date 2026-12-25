"use client";

import { useState, useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Save, Play, History, GitCompareArrows } from "lucide-react";
import { Policy } from "@prisma/client";
import { z } from "zod";

import { policySchema } from "@/lib/zod-schemas";
import { upsertPolicy } from "@/server/actions/policy";
import { diffObjects, formatWIB, type DiffEntry } from "@/lib/utils";
import type { PolicyVersionWithCreator } from "@/server/queries/policy";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type PolicyFormOutput = z.output<typeof policySchema>;
type PolicyFormInput = z.input<typeof policySchema>;

const SIMULASI_AKTIF = false;

interface PolicyFormProps {
  latestPolicies: Policy[];
  allPolicies: PolicyVersionWithCreator[];
  types: string[];
  units: { id: string; platNomor: string; tipe: string }[];
}

export function PolicyForm({ latestPolicies, allPolicies, types, units }: PolicyFormProps) {
  const [isLoading, setIsLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<"GLOBAL" | "TYPE" | "UNIT">("GLOBAL");
  const [selectedType, setSelectedType] = useState<string>(types[0] || "");
  const [selectedUnit, setSelectedUnit] = useState<string>(units[0]?.id || "");

  const [compareTarget, setCompareTarget] = useState<PolicyVersionWithCreator | null>(null);
  const [compareWithId, setCompareWithId] = useState<string>("");

  const getInitialValues = (): PolicyFormInput => {
    let policy;
    if (activeTab === "GLOBAL") {
      policy = latestPolicies.find((p) => p.scope === "GLOBAL" && p.scopeKey === null);
    } else if (activeTab === "TYPE") {
      policy = latestPolicies.find((p) => p.scope === "TYPE" && p.scopeKey === selectedType);
    } else {
      policy = latestPolicies.find((p) => p.scope === "UNIT" && p.scopeKey === selectedUnit);
    }

    const defaultValues: PolicyFormInput = {
      scope: activeTab,
      scopeKey: activeTab === "GLOBAL" ? null : activeTab === "TYPE" ? selectedType : selectedUnit,
      billingMode: "HYBRID",
      hargaPerJam: 10000,
      hargaHarian: 100000,
      minDurasiJam: 12,
      hargaMinimum: null,
      diskonMingguan: 0,
      diskonBulanan: 0,
      bufferJam: 2,
      bufferAntarJemput: 3,
      dendaTier: {
        mode: "PER_BLOK",
        blokMenit: 15,
        nominalPerBlok: 5000,
        hitungSetelahGrace: true,
        maksKaliHargaHarianPer24Jam: 1,
      },
      graceMenit: 15,
      depositNominal: 0,
      jamBuka: "08:00",
      jamTutup: "20:00",
      biayaLuarJam: 0,
      pendingTimeoutMenit: 120,
      maxDurasiHari: 30,
      refundH3Persen: 100,
      refundH1Persen: 50,
      refundNoShowPersen: 0,
      changeReason: "",
      effectiveFrom: undefined,
    };

    if (policy) {
      return {
        ...defaultValues,
        ...policy,
        effectiveFrom: undefined, // Pastikan kosong di state awal
        dendaTier: (policy.dendaTier || defaultValues.dendaTier) as PolicyFormOutput["dendaTier"],
        changeReason: "",
      };
    }
    return defaultValues;
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PolicyFormInput, unknown, PolicyFormOutput>({
    resolver: zodResolver(policySchema),
    defaultValues: getInitialValues(),
  });

  useEffect(() => {
    reset(getInitialValues());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedType, selectedUnit, reset]);

  const versionHistory = useMemo(() => {
    return allPolicies.filter((p) => {
      if (p.scope !== activeTab) return false;
      if (activeTab === "GLOBAL") return p.scopeKey === null;
      if (activeTab === "TYPE") return p.scopeKey === selectedType;
      return p.scopeKey === selectedUnit;
    });
  }, [allPolicies, activeTab, selectedType, selectedUnit]);

  function openCompare(target: PolicyVersionWithCreator) {
    setCompareTarget(target);
    const others = versionHistory.filter((v) => v.id !== target.id);
    setCompareWithId(others.length > 0 ? others[0]!.id : "");
  }

  function extractErrorMessage(details: unknown): string {
    if (!details || typeof details !== "object") return "Data tidak valid.";
    const obj = details as Record<string, { _errors?: string[] }>;
    for (const key in obj) {
      if (key === "_errors") continue;
      const field = obj[key];
      if (field?._errors?.length && field._errors.length > 0) {
        return `[${key}]: ${field._errors[0]}`;
      }
      const nested = extractErrorMessage(field);
      if (nested !== "Data tidak valid.") return nested;
    }
    return "Periksa kembali isian form Anda.";
  }

  async function onSubmit(data: PolicyFormOutput) {
    setIsLoading(true);
    try {
      // Pastikan effectiveFrom di-drop
      const payload = {
        ...data,
        effectiveFrom: undefined,
        scope: activeTab,
        scopeKey:
          activeTab === "GLOBAL" ? null : activeTab === "TYPE" ? selectedType : selectedUnit,
      };

      const result = await upsertPolicy(payload);

      if (!result.ok) {
        let errorMsg = "Periksa kembali input Anda.";
        if (result.error === "INVALID_INPUT" && "details" in result) {
          errorMsg = extractErrorMessage(result.details);
        } else if (result.error === "KONFLIK_VERSI") {
          errorMsg = "Konflik data. Silakan coba simpan lagi.";
        } else if ("message" in result && result.message) {
          errorMsg = result.message;
        }
        toast.error("Gagal menyimpan", { description: errorMsg, duration: 6000 });
        return;
      }

      toast.success("Policy berhasil disimpan sebagai versi baru!");

      // FIX: Bersihkan form (khususnya changeReason) agar siap untuk versi berikutnya.
      // JANGAN panggil router.refresh(). revalidatePath di server action sudah cukup.
      reset({
        ...data,
        changeReason: "",
        effectiveFrom: undefined,
      });
    } catch (error) {
      console.error(error);
      const msg = error instanceof Error ? error.message : "Terjadi kesalahan sistem.";
      toast.error("Gagal Menyimpan", { description: msg });
    } finally {
      // FIX: Pastikan loading selalu berhenti, apapun hasilnya.
      setIsLoading(false);
    }
  }

  const currentPolicy = latestPolicies.find(
    (p) =>
      p.scope === activeTab &&
      (activeTab === "GLOBAL"
        ? p.scopeKey === null
        : p.scopeKey === (activeTab === "TYPE" ? selectedType : selectedUnit))
  );

  const compareWith = versionHistory.find((v) => v.id === compareWithId);
  const olderVersion =
    compareTarget && compareWith
      ? compareTarget.version < compareWith.version
        ? compareTarget
        : compareWith
      : null;
  const newerVersion =
    compareTarget && compareWith
      ? compareTarget.version < compareWith.version
        ? compareWith
        : compareTarget
      : null;

  const diffs: DiffEntry[] = useMemo(() => {
    if (!olderVersion || !newerVersion) return [];
    return diffObjects(
      olderVersion as unknown as Record<string, unknown>,
      newerVersion as unknown as Record<string, unknown>
    );
  }, [olderVersion, newerVersion]);

  function formatDiffValue(v: unknown): string {
    if (v === null || v === undefined) return "—";
    if (typeof v === "object") return JSON.stringify(v);
    return String(v);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Policy Engine (Aturan Tarif)</h1>
          <p className="text-muted-foreground text-sm">
            Atur harga, denda, dan aturan sewa secara dinamis.
          </p>
        </div>
        {currentPolicy && (
          <Badge variant="outline" className="text-sm">
            Versi Aktif: v{currentPolicy.version}
          </Badge>
        )}
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "GLOBAL" | "TYPE" | "UNIT")}
        className="space-y-6"
      >
        <TabsList className="grid w-full max-w-md grid-cols-3">
          <TabsTrigger value="GLOBAL">Global</TabsTrigger>
          <TabsTrigger value="TYPE">Per Tipe</TabsTrigger>
          <TabsTrigger value="UNIT">Per Unit</TabsTrigger>
        </TabsList>

        <div className="bg-muted/30 rounded-lg border p-4">
          {activeTab === "TYPE" && (
            <div className="flex items-center gap-4">
              <Label htmlFor="select-type" className="w-32">
                Pilih Tipe Motor
              </Label>
              <select
                id="select-type"
                className="border-input bg-background h-9 rounded-md border px-3"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
              >
                {types.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === "UNIT" && (
            <div className="flex items-center gap-4">
              <Label htmlFor="select-unit" className="w-32">
                Pilih Unit Motor
              </Label>
              <select
                id="select-unit"
                className="border-input bg-background h-9 rounded-md border px-3"
                value={selectedUnit}
                onChange={(e) => setSelectedUnit(e.target.value)}
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.platNomor} - {u.tipe}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === "GLOBAL" && (
            <p className="text-muted-foreground text-sm">
              Aturan ini berlaku untuk semua motor yang tidak memiliki aturan khusus (Tipe/Unit).
            </p>
          )}
        </div>

        {/* ================= FORM EDIT ================= */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Tarif Dasar */}
            <Card>
              <CardHeader>
                <CardTitle>Tarif Dasar</CardTitle>
                <CardDescription>Harga sewa dan batas minimum.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Billing Mode</Label>
                  <select
                    {...register("billingMode")}
                    className="border-input bg-background h-9 w-full rounded-md border px-3"
                  >
                    <option value="HYBRID">Hybrid (Harian/Jam)</option>
                    <option value="HOURLY">Per Jam Saja</option>
                    <option value="FULL_DAY">Full Day</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Harga Per Jam (Rp)</Label>
                    <Input type="number" {...register("hargaPerJam")} />
                    {errors.hargaPerJam && (
                      <p className="text-destructive text-xs">{errors.hargaPerJam.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Harga Harian (Rp)</Label>
                    <Input type="number" {...register("hargaHarian")} />
                    {errors.hargaHarian && (
                      <p className="text-destructive text-xs">{errors.hargaHarian.message}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Minimal Durasi (Jam)</Label>
                    <Input type="number" {...register("minDurasiJam")} />
                    {errors.minDurasiJam && (
                      <p className="text-destructive text-xs">{errors.minDurasiJam.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Harga Minimum (Rp) (Opsional)</Label>
                    <Input
                      type="number"
                      {...register("hargaMinimum")}
                      placeholder="Kosongkan jika tidak ada"
                    />
                    {errors.hargaMinimum && (
                      <p className="text-destructive text-xs">{errors.hargaMinimum.message}</p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Denda & Buffer */}
            <Card>
              <CardHeader>
                <CardTitle>Denda & Buffer</CardTitle>
                <CardDescription>Aturan keterlambatan dan jeda persiapan.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Buffer Reguler (Jam)</Label>
                    <Input type="number" {...register("bufferJam")} />
                    {errors.bufferJam && (
                      <p className="text-destructive text-xs">{errors.bufferJam.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Buffer Antar-Jemput (Jam)</Label>
                    <Input type="number" {...register("bufferAntarJemput")} />
                    {errors.bufferAntarJemput && (
                      <p className="text-destructive text-xs">{errors.bufferAntarJemput.message}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Grace Period (Menit)</Label>
                    <Input type="number" {...register("graceMenit")} />
                    {errors.graceMenit && (
                      <p className="text-destructive text-xs">{errors.graceMenit.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Batas Denda (x Harga Harian)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      {...register("dendaTier.maksKaliHargaHarianPer24Jam")}
                    />
                    {errors.dendaTier?.maksKaliHargaHarianPer24Jam && (
                      <p className="text-destructive text-xs">
                        {errors.dendaTier.maksKaliHargaHarianPer24Jam.message}
                      </p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Denda Per Blok (Menit)</Label>
                    <Input type="number" {...register("dendaTier.blokMenit")} />
                    {errors.dendaTier?.blokMenit && (
                      <p className="text-destructive text-xs">
                        {errors.dendaTier.blokMenit.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Nominal Per Blok (Rp)</Label>
                    <Input type="number" {...register("dendaTier.nominalPerBlok")} />
                    {errors.dendaTier?.nominalPerBlok && (
                      <p className="text-destructive text-xs">
                        {errors.dendaTier.nominalPerBlok.message}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="checkbox"
                    id="hitungSetelahGrace"
                    {...register("dendaTier.hitungSetelahGrace")}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="hitungSetelahGrace" className="font-normal">
                    Hitung denda setelah grace period
                  </Label>
                </div>
              </CardContent>
            </Card>

            {/* Operasional & Diskon */}
            <Card>
              <CardHeader>
                <CardTitle>Operasional & Diskon</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Jam Buka</Label>
                    <Input type="time" {...register("jamBuka")} />
                    {errors.jamBuka && (
                      <p className="text-destructive text-xs">{errors.jamBuka.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Jam Tutup</Label>
                    <Input type="time" {...register("jamTutup")} />
                    {errors.jamTutup && (
                      <p className="text-destructive text-xs">{errors.jamTutup.message}</p>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Biaya Luar Jam (Rp)</Label>
                  <Input type="number" {...register("biayaLuarJam")} />
                  {errors.biayaLuarJam && (
                    <p className="text-destructive text-xs">{errors.biayaLuarJam.message}</p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Diskon Mingguan (%)</Label>
                    <Input type="number" {...register("diskonMingguan")} />
                    {errors.diskonMingguan && (
                      <p className="text-destructive text-xs">{errors.diskonMingguan.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Diskon Bulanan (%)</Label>
                    <Input type="number" {...register("diskonBulanan")} />
                    {errors.diskonBulanan && (
                      <p className="text-destructive text-xs">{errors.diskonBulanan.message}</p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Refund, Deposit & Batas */}
            <Card>
              <CardHeader>
                <CardTitle>Refund, Deposit & Batas</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Deposit Standar (Rp)</Label>
                  <Input type="number" {...register("depositNominal")} />
                  {errors.depositNominal && (
                    <p className="text-destructive text-xs">{errors.depositNominal.message}</p>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-2">
                    <Label className="text-xs">Refund H-3 (%)</Label>
                    <Input type="number" {...register("refundH3Persen")} />
                    {errors.refundH3Persen && (
                      <p className="text-destructive text-xs">{errors.refundH3Persen.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Refund H-1 (%)</Label>
                    <Input type="number" {...register("refundH1Persen")} />
                    {errors.refundH1Persen && (
                      <p className="text-destructive text-xs">{errors.refundH1Persen.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">No-Show (%)</Label>
                    <Input type="number" {...register("refundNoShowPersen")} />
                    {errors.refundNoShowPersen && (
                      <p className="text-destructive text-xs">
                        {errors.refundNoShowPersen.message}
                      </p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Timeout DP (Menit)</Label>
                    <Input type="number" {...register("pendingTimeoutMenit")} />
                    {errors.pendingTimeoutMenit && (
                      <p className="text-destructive text-xs">
                        {errors.pendingTimeoutMenit.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Maks Durasi (Hari)</Label>
                    <Input type="number" {...register("maxDurasiHari")} />
                    {errors.maxDurasiHari && (
                      <p className="text-destructive text-xs">{errors.maxDurasiHari.message}</p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className={!SIMULASI_AKTIF ? "opacity-60" : ""}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Play className="h-5 w-5" /> Simulasi Harga & Denda
              </CardTitle>
              <CardDescription>
                {!SIMULASI_AKTIF
                  ? "Panel simulasi akan tersedia di Sprint 2 dan Sprint 4."
                  : "Uji coba perhitungan sebelum menyimpan."}
              </CardDescription>
            </CardHeader>
          </Card>

          <div className="bg-background sticky bottom-4 flex flex-col gap-4 rounded-xl border p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full max-w-md space-y-1">
              <Label htmlFor="changeReason">Alasan Perubahan (Wajib)</Label>
              <Input
                id="changeReason"
                placeholder="Contoh: Naikkan tarif akhir tahun 2026"
                {...register("changeReason")}
              />
              {errors.changeReason && (
                <p className="text-destructive text-xs">{errors.changeReason.message}</p>
              )}
            </div>
            <Button type="submit" size="lg" disabled={isLoading} className="w-full sm:w-auto">
              {isLoading ? (
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              ) : (
                <Save className="mr-2 h-5 w-5" />
              )}
              Simpan sebagai versi baru
            </Button>
          </div>
        </form>

        {/* ================= RIWAYAT VERSI (POL-005) ================= */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-5 w-5" /> Riwayat Versi
            </CardTitle>
            <CardDescription>
              Semua versi policy untuk target{" "}
              <span className="font-medium">
                {activeTab === "GLOBAL"
                  ? "Global"
                  : activeTab === "TYPE"
                    ? `Tipe: ${selectedType}`
                    : `Unit: ${units.find((u) => u.id === selectedUnit)?.platNomor ?? selectedUnit}`}
              </span>
              . Klik &quot;Bandingkan&quot; untuk melihat perubahan antar versi.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {versionHistory.length === 0 ? (
              <p className="text-muted-foreground text-sm">Belum ada versi untuk target ini.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Versi</TableHead>
                    <TableHead>Berlaku Sejak</TableHead>
                    <TableHead>Dibuat Oleh</TableHead>
                    <TableHead>Alasan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {versionHistory.map((p) => {
                    const isActive = currentPolicy?.id === p.id;
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono font-medium">v{p.version}</TableCell>
                        <TableCell className="text-sm">{formatWIB(p.effectiveFrom)}</TableCell>
                        <TableCell className="text-sm">{p.creatorName}</TableCell>
                        <TableCell className="max-w-xs truncate text-sm">
                          {p.changeReason}
                        </TableCell>
                        <TableCell>{isActive && <Badge>Aktif</Badge>}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={versionHistory.length < 2}
                            onClick={() => openCompare(p)}
                          >
                            <GitCompareArrows className="mr-1.5 h-3.5 w-3.5" />
                            Bandingkan
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </Tabs>

      {/* ================= DIALOG PERBANDINGAN ================= */}
      <Dialog
        open={Boolean(compareTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setCompareTarget(null);
            setCompareWithId("");
          }
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitCompareArrows className="h-5 w-5" /> Bandingkan Versi
            </DialogTitle>
            <DialogDescription>
              {olderVersion && newerVersion
                ? `Menampilkan perubahan dari v${olderVersion.version} ke v${newerVersion.version}.`
                : "Pilih versi lain untuk dibandingkan."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="compare-with">Bandingkan dengan versi</Label>
              <Select value={compareWithId} onValueChange={setCompareWithId}>
                <SelectTrigger id="compare-with">
                  <SelectValue placeholder="Pilih versi pembanding" />
                </SelectTrigger>
                <SelectContent>
                  {versionHistory
                    .filter((v) => v.id !== compareTarget?.id)
                    .map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        v{v.version} — {v.changeReason || "(tanpa alasan)"}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="max-h-[60vh] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-1/3">Field</TableHead>
                    <TableHead>Dari</TableHead>
                    <TableHead>Ke</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {diffs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-muted-foreground h-24 text-center">
                        Tidak ada perbedaan field yang berubah.
                      </TableCell>
                    </TableRow>
                  ) : (
                    diffs.map((d) => (
                      <TableRow key={d.field}>
                        <TableCell className="font-mono text-xs">{d.field}</TableCell>
                        <TableCell className="text-destructive text-sm">
                          {formatDiffValue(d.dari)}
                        </TableCell>
                        <TableCell className="text-sm text-green-600">
                          {formatDiffValue(d.ke)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
