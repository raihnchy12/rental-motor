import { describe, it, expect, vi, beforeEach } from "vitest";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import AdminAuditPage from "@/app/(admin)/admin/(panel)/audit/page";
import type { Session } from "next-auth";

// Mock next/navigation untuk menangkap fungsi redirect
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

// Mock auth untuk mensimulasikan login
vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

// Mock listAuditLogs agar tidak perlu konek ke database asli saat test
vi.mock("@/server/queries/audit", () => ({
  listAuditLogs: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageCount: 0 }),
  AUDIT_ACTIONS: [],
}));

// FIX: Cast `auth` ke fungsi standar untuk menghindari konflik tipe overload middleware
const mockAuth = auth as unknown as () => Promise<Session | null>;

describe("AUDIT-003: Proteksi Halaman Audit Log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("harus me-redirect STAFF ke /admin/dashboard", async () => {
    // Simulasikan login sebagai STAFF
    vi.mocked(mockAuth).mockResolvedValue({
      user: { id: "1", role: "STAFF" },
      expires: "",
    } as Session);

    // Panggil komponen halaman
    await AdminAuditPage({ searchParams: Promise.resolve({}) });

    // Pastikan redirect dipanggil menuju dashboard
    expect(redirect).toHaveBeenCalledWith("/admin/dashboard");
  });

  it("harus mengizinkan OWNER membuka halaman (tidak redirect)", async () => {
    // Simulasikan login sebagai OWNER
    vi.mocked(mockAuth).mockResolvedValue({
      user: { id: "1", role: "OWNER" },
      expires: "",
    } as Session);

    // Panggil komponen halaman
    await AdminAuditPage({ searchParams: Promise.resolve({}) });

    // Pastikan redirect TIDAK dipanggil
    expect(redirect).not.toHaveBeenCalled();
  });
});
