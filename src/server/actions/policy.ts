"use server";

import { prisma } from "@/lib/prisma";
import { requireRole, UnauthorizedError, ForbiddenError } from "@/lib/auth-guard";
import { policySchema } from "@/lib/zod-schemas";
import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import { policyToAuditSummary } from "@/lib/policy-core";

export async function upsertPolicy(input: unknown) {
  try {
    const user = await requireRole("OWNER");

    const parsed = policySchema.safeParse(input);
    if (!parsed.success) {
      console.error("Zod Validation Error:", parsed.error.format());
      return {
        ok: false as const,
        error: "INVALID_INPUT" as const,
        details: parsed.error.format(),
      };
    }

    const data = parsed.data;

    const now = new Date();
    let effectiveFrom = now;
    if (data.effectiveFrom) {
      const inputDate = new Date(data.effectiveFrom);
      const diffInMinutes = (now.getTime() - inputDate.getTime()) / 60000;
      if (diffInMinutes > 60) {
        return {
          ok: false as const,
          error: "INVALID_INPUT" as const,
          message: "Tanggal berlaku (effectiveFrom) tidak boleh di masa lalu.",
        };
      }
      if (inputDate > now) {
        effectiveFrom = inputDate;
      }
    }

    const finalScopeKey = data.scope === "GLOBAL" ? null : data.scopeKey;
    if (data.scope !== "GLOBAL" && !finalScopeKey) {
      return {
        ok: false as const,
        error: "INVALID_INPUT" as const,
        message: "ScopeKey wajib diisi untuk scope TYPE/UNIT",
      };
    }

    let attempts = 0;
    const maxRetries = 3;

    while (attempts <= maxRetries) {
      try {
        const result = await prisma.$transaction(
          async (tx) => {
            const latestPolicy = await tx.policy.findFirst({
              where: { scope: data.scope, scopeKey: finalScopeKey },
              orderBy: { version: "desc" },
            });

            const nextVersion = (latestPolicy?.version ?? 0) + 1;

            const newPolicy = await tx.policy.create({
              data: {
                scope: data.scope,
                scopeKey: finalScopeKey,
                version: nextVersion,
                effectiveFrom: effectiveFrom,
                billingMode: data.billingMode,
                hargaPerJam: data.hargaPerJam,
                hargaHarian: data.hargaHarian,
                minDurasiJam: data.minDurasiJam,
                hargaMinimum: data.hargaMinimum,
                diskonMingguan: data.diskonMingguan,
                diskonBulanan: data.diskonBulanan,
                bufferJam: data.bufferJam,
                bufferAntarJemput: data.bufferAntarJemput,
                dendaTier: data.dendaTier,
                graceMenit: data.graceMenit,
                depositNominal: data.depositNominal,
                jamBuka: data.jamBuka,
                jamTutup: data.jamTutup,
                biayaLuarJam: data.biayaLuarJam,
                pendingTimeoutMenit: data.pendingTimeoutMenit,
                maxDurasiHari: data.maxDurasiHari,
                refundH3Persen: data.refundH3Persen,
                refundH1Persen: data.refundH1Persen,
                refundNoShowPersen: data.refundNoShowPersen,
                createdBy: user.id,
                changeReason: data.changeReason,
              },
            });

            await writeAudit(tx, {
              actorType: "USER",
              actorId: user.id,
              action: "policy.create_version",
              entityId: newPolicy.id,
              before: policyToAuditSummary(latestPolicy),
              after: policyToAuditSummary(newPolicy),
            });

            return newPolicy;
          },
          {
            maxWait: 10000,
            timeout: 15000,
          }
        );

        revalidatePath("/admin/policy");
        return { ok: true as const, policy: result };
      } catch (error) {
        // FIX: Ganti `any` dengan tipe objek yang aman
        const errorCode = (error as { code?: string })?.code;
        if (
          (isUniqueViolation(error) || errorCode === "P2034" || errorCode === "P2028") &&
          attempts < maxRetries
        ) {
          attempts++;
          console.warn(
            `[POL-003] Race condition / Timeout, retry ke-${attempts} dalam ${attempts * 500}ms...`
          );
          await new Promise((r) => setTimeout(r, attempts * 500));
          continue;
        }
        throw error;
      }
    }

    return {
      ok: false as const,
      error: "KONFLIK_VERSI" as const,
      message: "Gagal menyimpan karena konflik sistem. Silakan klik simpan sekali lagi.",
    };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return { ok: false as const, error: "UNAUTHORIZED" as const };
    }
    if (error instanceof ForbiddenError) {
      return { ok: false as const, error: "FORBIDDEN" as const };
    }
    console.error("Upsert Policy Error:", error);
    throw error;
  }
}
