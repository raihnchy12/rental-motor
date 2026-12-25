import { auth, signOut } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { LogOut, Menu } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { SidebarNav } from "@/components/admin/sidebar-nav";

export const instant = false;

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  if (!session?.user) {
    redirect("/admin/login");
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* --- DESKTOP SIDEBAR --- */}
      <aside className="bg-sidebar hidden w-64 shrink-0 border-r p-4 md:flex md:flex-col">
        <div className="mb-6 px-3 text-lg font-bold tracking-tight">Rental Motor Admin</div>
        <div className="flex-1 overflow-y-auto">
          <SidebarNav role={session.user.role} />
        </div>
      </aside>

      {/* --- MAIN CONTENT AREA --- */}
      <div className="flex flex-1 flex-col">
        {/* HEADER */}
        <header className="flex h-14 items-center justify-between border-b px-4 md:px-6">
          <div className="flex items-center gap-4">
            {/* --- MOBILE SIDEBAR TRIGGER --- */}
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="md:hidden">
                  <Menu className="h-5 w-5" />
                  <span className="sr-only">Toggle Menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-4">
                <div className="mb-6 px-3 text-lg font-bold tracking-tight">Rental Motor Admin</div>
                <SidebarNav role={session.user.role} />
              </SheetContent>
            </Sheet>

            <span className="font-semibold md:hidden">Admin Panel</span>
            <span className="hidden font-semibold md:inline-block">Panel Admin</span>
          </div>

          {/* USER INFO & LOGOUT */}
          <div className="flex items-center gap-4 text-sm">
            <div className="hidden text-right sm:block">
              <p className="leading-none font-medium">{session.user.name}</p>
              <p className="text-muted-foreground mt-1 text-xs uppercase">{session.user.role}</p>
            </div>

            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/admin/login" });
              }}
            >
              <Button variant="outline" size="sm" type="submit" className="h-9 px-3">
                <LogOut className="mr-2 h-4 w-4" />
                <span className="hidden sm:inline">Keluar</span>
              </Button>
            </form>
          </div>
        </header>

        {/* PAGE CONTENT */}
        <main className="bg-muted/20 flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
