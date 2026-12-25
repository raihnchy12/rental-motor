"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { AlertCircle, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const loginSchema = z.object({
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawCallbackUrl = searchParams.get("callbackUrl");

  // Validasi callbackUrl: hanya boleh path relatif yang diawali /admin dan bukan /admin/login
  const isValidAdminPath =
    rawCallbackUrl &&
    rawCallbackUrl.startsWith("/admin") &&
    !rawCallbackUrl.startsWith("/admin/login") &&
    !rawCallbackUrl.startsWith("//") &&
    !rawCallbackUrl.includes("://");

  const callbackUrl = isValidAdminPath ? rawCallbackUrl : "/admin/dashboard";

  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(data: LoginFormValues) {
    setIsLoading(true);
    setFormError(null);

    try {
      const result = await signIn("credentials", {
        email: data.email,
        password: data.password,
        redirect: false,
      });

      if (result?.error) {
        const isRateLimited =
          result.error === "rate_limit_exceeded" ||
          result.code === "rate_limit_exceeded" ||
          result.url?.includes("code=rate_limit_exceeded");

        if (isRateLimited) {
          const rateLimitMsg = "Terlalu banyak percobaan, coba lagi nanti";
          toast.error(rateLimitMsg);
          setFormError(rateLimitMsg);
        } else {
          toast.error("Login Gagal", {
            description: "Email atau password salah.",
          });
          setFormError("Email atau password salah.");
        }
        setIsLoading(false);
        return;
      }

      toast.success("Login Berhasil");
      router.push(callbackUrl);
      router.refresh();
    } catch {
      toast.error("Terjadi kesalahan sistem. Coba lagi.");
      setFormError("Terjadi kesalahan sistem. Coba lagi.");
      setIsLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {formError && (
        <div
          role="alert"
          className="bg-destructive/15 text-destructive flex items-center gap-2 rounded-md p-3 text-sm"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          placeholder="admin@rentalmotor.com"
          autoComplete="email"
          disabled={isLoading}
          {...register("email")}
        />
        {errors.email && <p className="text-destructive text-sm">{errors.email.message}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          placeholder="••••••••"
          autoComplete="current-password"
          disabled={isLoading}
          {...register("password")}
        />
        {errors.password && <p className="text-destructive text-sm">{errors.password.message}</p>}
      </div>

      <Button type="submit" className="w-full" disabled={isLoading}>
        {isLoading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Memproses...
          </>
        ) : (
          "Masuk"
        )}
      </Button>
    </form>
  );
}
