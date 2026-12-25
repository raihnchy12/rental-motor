"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function CopyKodeButton({ kode }: { kode: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(kode);
      setCopied(true);
      toast.success("Kode booking disalin");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback kalau clipboard API tidak tersedia (browser lama / non-HTTPS)
      toast.error(`Gagal menyalin. Salin manual: ${kode}`);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={handleCopy}
      aria-label="Salin kode booking"
      title="Salin kode booking"
    >
      {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
    </Button>
  );
}
