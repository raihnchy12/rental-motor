import { auth } from "@/auth";
import { redirect } from "next/navigation";

export default async function AdminLaporanPage() {
  const session = await auth();
  if (session?.user.role !== "OWNER") {
    redirect("/admin/dashboard");
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Laporan</h1>
      <p className="text-muted-foreground mt-2">Laporan pendapatan dan utilisasi (Khusus OWNER).</p>
    </div>
  );
}
