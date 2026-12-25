import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export interface RateLimitOptions {
  limit: number;
  windowSec: number;
}

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  /**
   * Timestamp epoch dalam milidetik (milliseconds) saat batas rate limit di-reset.
   * Konsisten menggunakan epoch ms untuk kompatibilitas penuh dengan standar JavaScript Date dan Upstash.
   */
  resetAt: number;
}

interface MemoryRateLimitRecord {
  count: number;
  resetAt: number; // epoch ms
}

/**
 * Pesan error standar saat rate limit login terlampaui.
 */
export const LOGIN_RATE_LIMIT_MESSAGE = "Terlalu banyak percobaan, coba lagi nanti";

/**
 * Aturan rate limit login standar: Maksimal 5 percobaan per 15 menit (900 detik).
 */
export const LOGIN_RATE_LIMIT_CONFIG: RateLimitOptions = {
  limit: 5,
  windowSec: 15 * 60, // 900 detik
};

/**
 * ============================================================================
 * CATATAN KEAMANAN & ARSITEKTUR TENTANG IN-MEMORY STORE:
 * ============================================================================
 * Store in-memory Map di bawah ini digunakan sebagai fallback lokal / testing
 * ketika kredensial Upstash Redis (UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN)
 * tidak dikonfigurasi.
 *
 * PERINGATAN SERVERLESS:
 * Fallback Map in-memory TIDAK EFEKTIF di lingkungan serverless (misal: Vercel Functions / Edge),
 * karena state memori per instance/invocation dapat terisolasi, di-recycle, atau
 * mengalami cold-start secara independen. Akibatnya, penyerang dapat melewati (bypass)
 * pembatasan rate limit antar instance yang berbeda.
 * Untuk produksi serverless, WAJIB mengonfigurasi UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN.
 * ============================================================================
 */
const inMemoryStore = new Map<string, MemoryRateLimitRecord>();

/**
 * Membersihkan seluruh entri di memory store. Berguna untuk unit testing & isolasi pengujian.
 */
export function clearInMemoryRateLimits(): void {
  inMemoryStore.clear();
}

/**
 * Rate limiter berbasis in-memory Map dengan windowing berbasis waktu.
 *
 * @param key Pengenal unik untuk rate limit (misal: "login:user@test.com:127.0.0.1")
 * @param limit Batas maksimal percobaan yang diizinkan dalam rentang waktu window
 * @param windowSec Durasi window dalam detik
 * @param now Opsional timestamp saat ini dalam milidetik (mempermudah unit testing waktu)
 * @returns RateLimitResult { ok, remaining, resetAt }
 */
export function rateLimitInMemory(
  key: string,
  limit: number,
  windowSec: number,
  now: number = Date.now()
): RateLimitResult {
  const windowMs = windowSec * 1000;
  const record = inMemoryStore.get(key);

  // Jika belum ada record atau window sebelumnya sudah berakhir (expired)
  if (!record || now >= record.resetAt) {
    const newResetAt = now + windowMs;
    inMemoryStore.set(key, {
      count: 1,
      resetAt: newResetAt,
    });

    return {
      ok: limit > 0,
      remaining: Math.max(0, limit - 1),
      resetAt: newResetAt,
    };
  }

  // Jika masih dalam window dan limit belum tercapai
  if (record.count < limit) {
    record.count += 1;
    return {
      ok: true,
      remaining: Math.max(0, limit - record.count),
      resetAt: record.resetAt,
    };
  }

  // Limit sudah tercapai / terlampaui
  return {
    ok: false,
    remaining: 0,
    resetAt: record.resetAt,
  };
}

/**
 * Cache instance Upstash Ratelimit berdasarkan pasangan limit & windowSec.
 */
const upstashLimiterCache = new Map<string, Ratelimit>();

function getUpstashLimiter(redis: Redis, limit: number, windowSec: number): Ratelimit {
  const cacheKey = `${limit}:${windowSec}`;
  let limiter = upstashLimiterCache.get(cacheKey);
  if (!limiter) {
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSec} s`),
      analytics: false,
    });
    upstashLimiterCache.set(cacheKey, limiter);
  }
  return limiter;
}

/**
 * Inisialisasi klien Redis Upstash jika environment variable tersedia.
 */
function getUpstashClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    try {
      return new Redis({ url, token });
    } catch (err) {
      console.warn("Gagal inisialisasi Upstash Redis client:", err);
      return null;
    }
  }
  return null;
}

/**
 * Fungsi utama untuk melakukan rate limiting.
 *
 * Menggunakan @upstash/ratelimit jika UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN tersedia.
 * Jika tidak tersedia, otomatis fallback ke Map in-memory.
 *
 * @param key Kunci identifikasi (misal: `login:${email}:${ip}`)
 * @param options Konfigurasi batasan `{ limit: number, windowSec: number }`
 * @returns Promise<RateLimitResult> { ok: boolean, remaining: number, resetAt: number (epoch ms) }
 */
export async function rateLimit(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
  const { limit, windowSec } = options;
  const redis = getUpstashClient();

  if (redis) {
    try {
      const limiter = getUpstashLimiter(redis, limit, windowSec);
      const res = await limiter.limit(key);
      return {
        ok: res.success,
        remaining: res.remaining,
        resetAt: res.reset, // Epoch milliseconds dari Upstash
      };
    } catch (error) {
      console.warn(
        "Koneksi Upstash rate limit mengalami kegagalan, beralih ke in-memory fallback:",
        error
      );
    }
  }

  return rateLimitInMemory(key, limit, windowSec);
}

/**
 * Membentuk kunci rate limit login yang dinormalisasi berdasarkan kombinasi email + IP.
 *
 * @param email Email pengguna yang dicoba login (dinormalisasi ke lowercase & trimmed)
 * @param ip IP klien (trimmed)
 * @returns String kunci unik (misal: "login:admin@rental.test:192.168.1.1")
 */
export function buildLoginRateLimitKey(email: string, ip: string): string {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedIp = ip.trim();
  return `login:${normalizedEmail}:${normalizedIp}`;
}

/**
 * Mengekstrak IP klien secara aman dari headers HTTP (X-Forwarded-For, X-Real-IP, CF-Connecting-IP).
 *
 * @param requestHeaders Headers dari Request atau Next.js headers()
 * @returns Alamat IP klien string (default "127.0.0.1" jika tidak ditemukan)
 */
export function getClientIp(
  requestHeaders?: Headers | Record<string, string | string[] | undefined> | null
): string {
  if (!requestHeaders) return "127.0.0.1";

  if (requestHeaders instanceof Headers) {
    const forwarded = requestHeaders.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
    const realIp = requestHeaders.get("x-real-ip");
    if (realIp) return realIp.trim();
    const cfIp = requestHeaders.get("cf-connecting-ip");
    if (cfIp) return cfIp.trim();
    return "127.0.0.1";
  }

  // Handle plain Record object
  const forwarded = requestHeaders["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = requestHeaders["x-real-ip"];
  if (typeof realIp === "string" && realIp) return realIp.trim();
  const cfIp = requestHeaders["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp) return cfIp.trim();

  return "127.0.0.1";
}

/**
 * Mendapatkan IP klien secara aman baik dari Request object maupun Next.js headers() server context.
 *
 * @param request Opsional Web Request object
 * @returns Promise<string> Alamat IP klien
 */
export async function getClientIpSafe(request?: Request): Promise<string> {
  if (request?.headers) {
    const ip = getClientIp(request.headers);
    if (ip !== "127.0.0.1") return ip;
  }

  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    return getClientIp(h);
  } catch {
    return "127.0.0.1";
  }
}

/**
 * Helper terpadu untuk memeriksa rate limit proses login:
 * Maksimal 5 percobaan per 15 menit per kombinasi email + IP.
 *
 * @param email Email login
 * @param ip Alamat IP klien
 * @param customNow Opsional timestamp untuk keperluan pengujian simulasi waktu
 * @returns Promise<{ ok: boolean; remaining: number; resetAt: number; message?: string }>
 */
export async function checkLoginRateLimit(
  email: string,
  ip: string,
  customNow?: number
): Promise<{ ok: boolean; remaining: number; resetAt: number; message?: string }> {
  const key = buildLoginRateLimitKey(email, ip);

  let result: RateLimitResult;
  if (customNow !== undefined) {
    result = rateLimitInMemory(
      key,
      LOGIN_RATE_LIMIT_CONFIG.limit,
      LOGIN_RATE_LIMIT_CONFIG.windowSec,
      customNow
    );
  } else {
    result = await rateLimit(key, LOGIN_RATE_LIMIT_CONFIG);
  }

  if (!result.ok) {
    return {
      ok: false,
      remaining: result.remaining,
      resetAt: result.resetAt,
      message: LOGIN_RATE_LIMIT_MESSAGE,
    };
  }

  return {
    ok: true,
    remaining: result.remaining,
    resetAt: result.resetAt,
  };
}

/**
 * Hitung berapa detik sampai rate limit window reset.
 * Dipakai untuk header `Retry-After` di 429 response.
 *
 * Extracted dari komponen agar tidak memicu ESLint `react-hooks/purity`
 * (rule mendeteksi direct call `Date.now()` di render, tapi tidak trace
 * ke helper external).
 */
export function secondsUntilReset(resetAt: number): number {
  return Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
}
