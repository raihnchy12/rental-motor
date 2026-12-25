import { z } from "zod";

/**
 * Skema validasi untuk Environment Variables sisi server.
 *
 * Catatan penting:
 * - Untuk field OPSIONAL, gunakan `.optional().or(z.literal(""))` agar
 *   empty string ("") dari .env.local tidak memicu error validasi.
 * - Next.js menganggap `FOO=""` sebagai string kosong, bukan undefined.
 * - Field WAJIB tidak boleh di-set "" — akan fail (sesuai harapan).
 */
const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // --- Wajib ---
  DATABASE_URL: z.string().url("DATABASE_URL harus berupa URL PostgreSQL yang valid"),
  DIRECT_URL: z.string().url("DIRECT_URL harus berupa URL yang valid").optional().or(z.literal("")),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET wajib diisi dan minimal 32 karakter"),
  AUTH_URL: z.string().url("AUTH_URL harus berupa URL yang valid"),
  CRON_SECRET: z.string().min(32, "CRON_SECRET wajib diisi dan minimal 32 karakter"),

  // --- Opsional di dev, wajib di production (dicek terpisah oleh helper) ---
  S3_ENDPOINT: z.string().url().optional().or(z.literal("")),
  S3_REGION: z.string().min(1).optional().or(z.literal("")),
  S3_BUCKET: z.string().min(1).optional().or(z.literal("")),
  S3_ACCESS_KEY: z.string().min(1).optional().or(z.literal("")),
  S3_SECRET_KEY: z.string().min(1).optional().or(z.literal("")),

  RESEND_API_KEY: z.string().min(1).optional().or(z.literal("")),
  EMAIL_FROM: z.string().email().optional().or(z.literal("")),

  SENTRY_DSN: z.string().url().optional().or(z.literal("")),
  TURNSTILE_SECRET_KEY: z.string().min(1).optional().or(z.literal("")),

  // Rate Limiting (Upstash Redis) - Opsional, fallback ke in-memory Map jika tidak diisi
  UPSTASH_REDIS_REST_URL: z.string().url().optional().or(z.literal("")),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional().or(z.literal("")),

  // Build-time vars (tidak divalidasi strict, hanya untuk type-safe access)
  SENTRY_ORG: z.string().optional().or(z.literal("")),
  SENTRY_PROJECT: z.string().optional().or(z.literal("")),
  SENTRY_AUTH_TOKEN: z.string().optional().or(z.literal("")),
  ENABLE_DEBUG_ROUTES: z.enum(["true", "false"]).optional().or(z.literal("")),
});

/**
 * Skema validasi untuk Environment Variables sisi client (diawali NEXT_PUBLIC_).
 */
const clientEnvSchema = z.object({
  NEXT_PUBLIC_BASE_URL: z.string().url("NEXT_PUBLIC_BASE_URL harus berupa URL yang valid"),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1).optional().or(z.literal("")),
});

const _mergedEnv = {
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  DIRECT_URL: process.env.DIRECT_URL,
  AUTH_SECRET: process.env.AUTH_SECRET,
  AUTH_URL: process.env.AUTH_URL,
  CRON_SECRET: process.env.CRON_SECRET,
  S3_ENDPOINT: process.env.S3_ENDPOINT,
  S3_REGION: process.env.S3_REGION,
  S3_BUCKET: process.env.S3_BUCKET,
  S3_ACCESS_KEY: process.env.S3_ACCESS_KEY,
  S3_SECRET_KEY: process.env.S3_SECRET_KEY,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  EMAIL_FROM: process.env.EMAIL_FROM,
  SENTRY_DSN: process.env.SENTRY_DSN,
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  SENTRY_ORG: process.env.SENTRY_ORG,
  SENTRY_PROJECT: process.env.SENTRY_PROJECT,
  SENTRY_AUTH_TOKEN: process.env.SENTRY_AUTH_TOKEN,
  ENABLE_DEBUG_ROUTES: process.env.ENABLE_DEBUG_ROUTES,
  TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
  NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
};

const parsedServer = serverEnvSchema.safeParse(_mergedEnv);
const parsedClient = clientEnvSchema.safeParse(_mergedEnv);

if (!parsedServer.success || !parsedClient.success) {
  console.error(
    "❌ Kesalahan konfigurasi Environment Variables (Zod Validation Failed):\n",
    JSON.stringify(
      {
        serverErrors: parsedServer.success ? null : parsedServer.error.format(),
        clientErrors: parsedClient.success ? null : parsedClient.error.format(),
      },
      null,
      2
    )
  );
  throw new Error(
    "Gagal menjalankan aplikasi karena Environment Variables tidak valid atau belum lengkap."
  );
}

export const serverEnv = parsedServer.data;
export const publicEnv = parsedClient.data;
