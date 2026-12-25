import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { LoginForm } from "@/components/admin/login-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// 1. Pisahkan logika pengecekan session ke komponen kecil
async function LoginChecker() {
  const session = await auth();
  if (session?.user) {
    redirect("/admin/dashboard");
  }
  return null; // Jika belum login, jangan tampilkan apa-apa, biarkan form muncul
}

export default function AdminLoginPage() {
  return (
    <main className="bg-muted/30 flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Rental Motor Admin</CardTitle>
          <CardDescription>Masukkan kredensial Anda untuk mengakses panel.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* 2. Bungkus pengecekan dengan Suspense */}
          <Suspense fallback={null}>
            <LoginChecker />
          </Suspense>

          <Suspense
            fallback={
              <div className="text-muted-foreground text-center text-sm">Memuat form...</div>
            }
          >
            <LoginForm />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
