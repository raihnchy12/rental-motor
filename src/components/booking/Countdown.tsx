"use client";

import { useEffect, useRef, useState } from "react";
import { formatCountdown } from "@/lib/countdown";

interface CountdownProps {
  /** ISO timestamp deadline (dari server) */
  deadlineISO: string;
  /** ISO timestamp "sekarang" menurut server saat render (untuk clock offset) */
  serverNowISO: string;
  /** Dipanggil sekali saat countdown mencapai 0 */
  onExpire?: () => void;
  className?: string;
}

/**
 * Komponen countdown client-side dengan **clock offset server**.
 *
 * Kenapa pakai offset (bukan langsung `Date.now()`):
 * - Kalau user memajukan/memundurkan jam perangkat, countdown jadi salah.
 * - Dengan offset (`serverNow - clientNow`), kita koreksi drift sehingga
 *   countdown akurat berdasarkan jam server.
 * - Juga tahan terhadap tab background yang di-throttle browser (interval
 *   bisa delay) — karena tiap tick hitung ulang `deadline - nowAdjusted`.
 */
export function Countdown({ deadlineISO, serverNowISO, onExpire, className }: CountdownProps) {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  // Keep callback fresh tanpa re-subscribe interval
  useEffect(() => {
    onExpireRef.current = onExpire;
  });

  useEffect(() => {
    const deadlineMs = new Date(deadlineISO).getTime();
    const serverNowMs = new Date(serverNowISO).getTime();
    // clockOffset = server - client. Kalau clock client maju 5 menit,
    // offset = -5 menit. Adjusted time = clientNow + offset = serverNow.
    const clockOffset = serverNowMs - Date.now();

    expiredRef.current = false;

    function tick(): boolean {
      const nowServerAdjusted = Date.now() + clockOffset;
      const remaining = deadlineMs - nowServerAdjusted;

      if (remaining <= 0) {
        setRemainingMs(0);
        if (!expiredRef.current) {
          expiredRef.current = true;
          onExpireRef.current?.();
        }
        return false;
      }

      setRemainingMs(remaining);
      return true;
    }

    // Tick pertama sinkron (tanpa nunggu 1 detik)
    if (!tick()) return;

    const intervalId = setInterval(() => {
      if (!tick()) clearInterval(intervalId);
    }, 1000);

    return () => clearInterval(intervalId);
  }, [deadlineISO, serverNowISO]);

  // Sebelum mount (SSR) → placeholder netral, tidak mismatch
  if (remainingMs === null) {
    return <span className={className}>…</span>;
  }

  if (remainingMs <= 0) {
    return <span className={className}>00:00</span>;
  }

  return (
    <span className={className} suppressHydrationWarning>
      {formatCountdown(remainingMs)}
    </span>
  );
}
