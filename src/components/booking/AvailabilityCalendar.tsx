"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { DateRange } from "react-day-picker";
import { id as localeId } from "date-fns/locale";
import { AlertCircle, Loader2 } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import { toDateKey, toMonthKey } from "@/lib/utils";

interface AvailabilityCalendarProps {
  unitId: string;
  selected?: DateRange;
  onSelect?: (range: DateRange | undefined) => void;
  blockedDatesOverride?: string[];
}

interface AvailabilityResponse {
  blockedDates: string[];
}

// Fungsi ini sekarang menerima string (YYYY-MM) bukan objek Date
async function fetchBlockedDates(unitId: string, monthKey: string): Promise<AvailabilityResponse> {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10) - 1;

  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0, 23, 59, 59);

  const res = await fetch("/api/availability", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mulai: start.toISOString(),
      selesai: end.toISOString(),
      mode: "kalender",
      unitId,
      bulan: monthKey,
    }),
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload?.message || "Gagal memuat ketersediaan");
  }
  return res.json();
}

export function AvailabilityCalendar({
  unitId,
  selected,
  onSelect,
  blockedDatesOverride,
}: AvailabilityCalendarProps) {
  // 1. Normalisasi state month (tanggal 1, jam 00:00:00) untuk mencegah re-render berlebih
  const [month, setMonth] = useState<Date>(() => {
    const d = new Date();
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d;
  });

  // 2. Gunakan string "YYYY-MM" sebagai kunci query
  const monthKey = toMonthKey(month);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["availability", unitId, monthKey],
    queryFn: () => fetchBlockedDates(unitId, monthKey), // Hanya dependensi primitif (string)
    staleTime: 30_000,
    enabled: Boolean(unitId),
  });

  const blockedDates = useMemo(() => {
    const set = new Set<string>(data?.blockedDates ?? []);
    for (const d of blockedDatesOverride ?? []) set.add(d);
    return set;
  }, [data, blockedDatesOverride]);

  const today = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }, []);

  const disabledMatcher = useMemo(
    () => [{ before: today }, (date: Date) => blockedDates.has(toDateKey(date))],
    [today, blockedDates]
  );

  // 3. Handler khusus untuk normalisasi bulan saat user klik panah next/prev
  const handleMonthChange = (newMonth: Date) => {
    const normalized = new Date(newMonth);
    normalized.setDate(1);
    normalized.setHours(0, 0, 0, 0);
    setMonth(normalized);
  };

  return (
    <div className="space-y-3">
      <div className="bg-card inline-block rounded-md border p-2">
        <Calendar
          mode="range"
          selected={selected}
          onSelect={onSelect}
          month={month}
          onMonthChange={handleMonthChange}
          locale={localeId}
          disabled={disabledMatcher}
          numberOfMonths={1}
          aria-label="Kalender ketersediaan unit motor"
        />
      </div>

      {isLoading && (
        <div className="text-muted-foreground flex items-center gap-2 text-xs">
          <Loader2 className="h-3 w-3 animate-spin" />
          Memuat ketersediaan...
        </div>
      )}
      {isError && (
        <div className="border-destructive/30 bg-destructive/10 text-destructive flex items-start gap-2 rounded-md border px-3 py-2 text-xs">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {error instanceof Error
              ? error.message
              : "Gagal memuat ketersediaan. Tanggal mungkin tidak akurat."}
          </span>
        </div>
      )}

      <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="border-primary bg-primary h-3 w-3 rounded border-2" />
          <span>Dipilih</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="border-border bg-background h-3 w-3 rounded border" />
          <span>Tersedia</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="bg-muted h-3 w-3 rounded opacity-50" />
          <span>Lampau / Terblokir</span>
        </div>
      </div>
    </div>
  );
}
