"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { hitungHarga, validateBookingWindow } from "@/lib/pricing";
import type { PolicyData } from "@/lib/policy";

interface UseHargaPreviewProps {
  mulai: Date | null;
  selesai: Date | null;
  policy: PolicyData;
  denganAntarJemput: boolean;
}

export function useHargaPreview({ mulai, selesai, policy }: UseHargaPreviewProps) {
  const [debouncedMulai, setDebouncedMulai] = useState<Date | null>(mulai);
  const [debouncedSelesai, setDebouncedSelesai] = useState<Date | null>(selesai);

  // Track timestamp terakhir via ref — cegah infinite debounce loop
  const lastDebouncedRef = useRef<{
    mulai: number | null;
    selesai: number | null;
  }>({
    mulai: mulai?.getTime() ?? null,
    selesai: selesai?.getTime() ?? null,
  });

  useEffect(() => {
    const mulaiTime = mulai?.getTime() ?? null;
    const selesaiTime = selesai?.getTime() ?? null;

    if (
      mulaiTime === lastDebouncedRef.current.mulai &&
      selesaiTime === lastDebouncedRef.current.selesai
    ) {
      return;
    }

    const handler = setTimeout(() => {
      lastDebouncedRef.current = { mulai: mulaiTime, selesai: selesaiTime };
      setDebouncedMulai(mulai);
      setDebouncedSelesai(selesai);
    }, 200);

    return () => clearTimeout(handler);
  }, [mulai, selesai]);

  return useMemo(() => {
    if (!debouncedMulai || !debouncedSelesai) {
      return {
        isValid: false,
        errors: ["Pilih tanggal mulai dan selesai."],
        harga: null,
      };
    }

    const validasi = validateBookingWindow(debouncedMulai, debouncedSelesai, policy);

    let harga = null;
    if (debouncedSelesai > debouncedMulai) {
      try {
        harga = hitungHarga(debouncedMulai, debouncedSelesai, policy, {
          biayaLuarJam: validasi.biayaLuarJam,
        });
      } catch {
        // Abaikan
      }
    }

    return {
      isValid: validasi.ok,
      errors: validasi.errors,
      harga,
    };
  }, [debouncedMulai, debouncedSelesai, policy]);
}
