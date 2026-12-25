"use client";

import { useState } from "react";
import { UploadCloud, CheckCircle2, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface FileUploadProps {
  label: string;
  onUploadSuccess: (fileKey: string) => void;
  value?: string;
}

export function FileUpload({ label, onUploadSuccess, value }: FileUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);

    // 1. Validasi Client (Max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      setError("Ukuran file maksimal 2MB.");
      return;
    }

    // 2. Validasi Tipe
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowedTypes.includes(file.type)) {
      setError("Format file harus JPG, PNG, WEBP, atau PDF.");
      return;
    }

    setIsUploading(true);

    try {
      // 3. Minta Signature ke Backend Next.js (/api/upload)
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type,
          size: file.size,
        }),
      });

      const authData = await res.json();
      if (!res.ok) throw new Error(authData.error || "Gagal mendapatkan izin upload");

      // 4. Siapkan FormData untuk Cloudinary
      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", authData.apiKey);
      formData.append("timestamp", authData.timestamp.toString());
      formData.append("signature", authData.signature);
      formData.append("folder", authData.folder);

      // 🔥 PENTING: Gunakan "private" agar foto KTP/SIM tidak bisa diakses publik
      // (Jika ingin mengetes apakah file masuk ke Cloudinary, ubah sementara menjadi "upload")
      formData.append("type", "private");

      // 5. Tembak langsung ke API Cloudinary
      const uploadRes = await fetch(
        `https://api.cloudinary.com/v1_1/${authData.cloudName}/auto/upload`,
        {
          method: "POST",
          body: formData,
        }
      );

      const uploadResult = await uploadRes.json();
      if (!uploadRes.ok) {
        throw new Error(uploadResult.error?.message || "Gagal upload ke Cloudinary");
      }

      // 6. Simpan public_id (sebagai fileKey) ke form
      setFileName(file.name);
      onUploadSuccess(uploadResult.public_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan upload");
    } finally {
      setIsUploading(false);
    }
  }

  const handleRemove = () => {
    setFileName(null);
    onUploadSuccess("");
  };

  // Jika sudah ada file (value terisi)
  if (value && fileName) {
    return (
      <div className="bg-muted/20 flex items-center justify-between rounded-lg border p-4">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-green-500" />
          <div>
            <p className="text-sm font-medium">{label} Terunggah</p>
            <p className="text-muted-foreground max-w-[150px] truncate text-xs">{fileName}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleRemove}
          className="text-destructive"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="hover:bg-muted/50 relative cursor-pointer rounded-lg border-2 border-dashed p-4 text-center transition-colors">
        <input
          type="file"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={handleFileChange}
          disabled={isUploading}
        />
        {isUploading ? (
          <Loader2 className="text-primary mx-auto h-6 w-6 animate-spin" />
        ) : (
          <UploadCloud className="text-muted-foreground mx-auto h-6 w-6" />
        )}
        <p className="mt-2 text-sm font-medium">
          {isUploading ? "Mengunggah..." : `Upload ${label}`}
        </p>
        <p className="text-muted-foreground text-xs">JPG, PNG, PDF (Maks 2MB)</p>
      </div>
      {error && <p className="text-destructive mt-1 text-xs">{error}</p>}
    </div>
  );
}
