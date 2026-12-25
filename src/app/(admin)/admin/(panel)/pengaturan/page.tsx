import { auth } from "@/auth";
import { redirect } from "next/navigation";

export default async function AdminPengaturanPage() {
  const session = await auth();
  if (session?.user.role !== "OWNER") {
    redirect("/admin/dashboard");
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Pengaturan Sistem</h1>
      <p className="text-muted-foreground mt-2">
        Konfigurasi parameter global, nomor WhatsApp, persentase DP, dan mode pemeliharaan.
      </p>
    </div>
  );
}
