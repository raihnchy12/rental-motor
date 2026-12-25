"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  CalendarDays,
  Bike,
  Users,
  Shield,
  FileText,
  BarChart3,
  Settings,
  CreditCard,
} from "lucide-react";

const menus = [
  { name: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard, ownerOnly: false },
  { name: "Timeline", href: "/admin/timeline", icon: CalendarDays, ownerOnly: false },
  { name: "Armada", href: "/admin/armada", icon: Bike, ownerOnly: false },
  { name: "Pelanggan", href: "/admin/pelanggan", icon: Users, ownerOnly: false },
  { name: "Transaksi", href: "/admin/transaksi", icon: CreditCard, ownerOnly: false },
  { name: "Policy", href: "/admin/policy", icon: Shield, ownerOnly: true },
  { name: "Audit Log", href: "/admin/audit", icon: FileText, ownerOnly: true },
  { name: "Laporan", href: "/admin/laporan", icon: BarChart3, ownerOnly: true },
  { name: "Setting", href: "/admin/pengaturan", icon: Settings, ownerOnly: true },
];

export function SidebarNav({ role }: { role: "OWNER" | "STAFF" }) {
  const pathname = usePathname();

  return (
    <nav className="space-y-1">
      {menus.map((menu) => {
        // Sembunyikan menu ownerOnly jika user bukan OWNER
        if (menu.ownerOnly && role !== "OWNER") return null;

        const isActive = pathname.startsWith(menu.href);

        return (
          <Link
            key={menu.name}
            href={menu.href}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <menu.icon className="h-4 w-4" />
            {menu.name}
          </Link>
        );
      })}
    </nav>
  );
}
