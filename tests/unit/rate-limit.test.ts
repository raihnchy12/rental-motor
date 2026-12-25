import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  rateLimit,
  rateLimitInMemory,
  clearInMemoryRateLimits,
  buildLoginRateLimitKey,
  getClientIp,
  checkLoginRateLimit,
  LOGIN_RATE_LIMIT_MESSAGE,
  LOGIN_RATE_LIMIT_CONFIG,
} from "@/lib/rate-limit";
import { loginAction } from "@/server/actions/auth.actions";

vi.mock("@/auth", () => ({
  signIn: vi.fn(),
  auth: vi.fn(),
}));

describe("Rate Limiting Service & Login Integration (AUTH-007 & AUTH-008)", () => {
  describe("rateLimit Fallback In-Memory dengan Vitest Fake Timers (AUTH-008)", () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
      vi.useFakeTimers();
      clearInMemoryRateLimits();
      // Pastikan kredensial Upstash kosong agar selalu menguji jalur fallback in-memory
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
    });

    afterEach(() => {
      vi.useRealTimers();
      process.env = { ...originalEnv };
    });

    it("menguji kondisi limit tercapai: permintaan 1..limit lolos, permintaan (limit + 1) ditolak", async () => {
      const key = "fake-timer:limit-test";
      const limit = 4;
      const windowSec = 30;

      // Permintaan ke-1 s/d ke-limit harus lolos (ok: true) dengan remaining yang berkurang
      for (let i = 1; i <= limit; i++) {
        const res = await rateLimit(key, { limit, windowSec });
        expect(res.ok).toBe(true);
        expect(res.remaining).toBe(limit - i);
      }

      // Permintaan ke-(limit + 1) harus ditolak (ok: false, remaining: 0)
      const rejected = await rateLimit(key, { limit, windowSec });
      expect(rejected.ok).toBe(false);
      expect(rejected.remaining).toBe(0);
    });

    it("menguji reset setelah window berakhir: kuota kembali ter-reset setelah waktu dimajukan melewati windowSec", async () => {
      const key = "fake-timer:window-reset";
      const limit = 3;
      const windowSec = 20;

      // Habiskan kuota limit
      for (let i = 0; i < limit; i++) {
        const res = await rateLimit(key, { limit, windowSec });
        expect(res.ok).toBe(true);
      }

      // Permintaan saat ini harus ditolak
      const blocked = await rateLimit(key, { limit, windowSec });
      expect(blocked.ok).toBe(false);

      // Majukan waktu parsial (10 detik dari 20 detik) - masih harus tetap ditolak
      vi.advanceTimersByTime(10 * 1000);
      const stillBlocked = await rateLimit(key, { limit, windowSec });
      expect(stillBlocked.ok).toBe(false);

      // Majukan waktu melewati sisa window (11 detik lagi -> total 21 detik > 20 detik)
      vi.advanceTimersByTime(11 * 1000);

      // Setelah window berakhir, kunci yang sama kembali diizinkan dengan kuota ter-reset
      const resetRes = await rateLimit(key, { limit, windowSec });
      expect(resetRes.ok).toBe(true);
      expect(resetRes.remaining).toBe(limit - 1);
    });

    it("menguji key berbeda terpisah: saat satu key mencapai limit, key lain tetap diizinkan", async () => {
      const keyA = "fake-timer:client-a";
      const keyB = "fake-timer:client-b";
      const limit = 2;
      const windowSec = 60;

      // Habiskan kuota keyA
      for (let i = 0; i < limit; i++) {
        await rateLimit(keyA, { limit, windowSec });
      }

      // keyA sudah mencapai limit dan ditolak
      const resABlocked = await rateLimit(keyA, { limit, windowSec });
      expect(resABlocked.ok).toBe(false);

      // keyB adalah kunci yang berbeda, harus tetap diizinkan dengan kuota penuh
      const resB1 = await rateLimit(keyB, { limit, windowSec });
      expect(resB1.ok).toBe(true);
      expect(resB1.remaining).toBe(limit - 1);

      const resB2 = await rateLimit(keyB, { limit, windowSec });
      expect(resB2.ok).toBe(true);
      expect(resB2.remaining).toBe(0);
    });
  });

  describe("Fungsi rateLimit & Fallback In-Memory Umum", () => {
    beforeEach(() => {
      clearInMemoryRateLimits();
      vi.clearAllMocks();
    });

    it("harus berhasil pada pemanggilan pertama dalam batas limit dan mengurangi remaining", async () => {
      const key = "test:first-call";
      const result = await rateLimit(key, { limit: 3, windowSec: 60 });

      expect(result.ok).toBe(true);
      expect(result.remaining).toBe(2);
      expect(result.resetAt).toBeGreaterThan(Date.now());
    });

    it("harus mengurangi remaining secara akurat pada setiap pemanggilan berurutan", async () => {
      const key = "test:sequential";
      const opt = { limit: 3, windowSec: 60 };

      const res1 = await rateLimit(key, opt);
      expect(res1.ok).toBe(true);
      expect(res1.remaining).toBe(2);

      const res2 = await rateLimit(key, opt);
      expect(res2.ok).toBe(true);
      expect(res2.remaining).toBe(1);

      const res3 = await rateLimit(key, opt);
      expect(res3.ok).toBe(true);
      expect(res3.remaining).toBe(0);

      // Pemanggilan ke-4 (melebihi limit) harus ditolak
      const res4 = await rateLimit(key, opt);
      expect(res4.ok).toBe(false);
      expect(res4.remaining).toBe(0);
    });

    it("harus mereset window pada rateLimitInMemory dengan waktu simulasi deterministik", () => {
      const key = "test:window-reset-memory";
      const limit = 2;
      const windowSec = 10;
      const initialTime = 1700000000000;

      // Panggilan 1 & 2
      const res1 = rateLimitInMemory(key, limit, windowSec, initialTime);
      expect(res1.ok).toBe(true);
      expect(res1.remaining).toBe(1);

      const res2 = rateLimitInMemory(key, limit, windowSec, initialTime + 1000);
      expect(res2.ok).toBe(true);
      expect(res2.remaining).toBe(0);

      // Panggilan ke-3 ditolak sebelum window habis (detik ke-9)
      const res3 = rateLimitInMemory(key, limit, windowSec, initialTime + 9000);
      expect(res3.ok).toBe(false);
      expect(res3.remaining).toBe(0);

      // Panggilan ke-4 setelah window habis (detik ke-11) harus diizinkan kembali
      const res4 = rateLimitInMemory(key, limit, windowSec, initialTime + 11000);
      expect(res4.ok).toBe(true);
      expect(res4.remaining).toBe(1);
    });

    it("harus memisahkan batas rate limit untuk key yang berbeda", async () => {
      const keyA = "test:user-a";
      const keyB = "test:user-b";
      const opt = { limit: 1, windowSec: 60 };

      const resA1 = await rateLimit(keyA, opt);
      expect(resA1.ok).toBe(true);

      const resA2 = await rateLimit(keyA, opt);
      expect(resA2.ok).toBe(false);

      // Key B belum pernah dipakai, harus tetap diizinkan
      const resB1 = await rateLimit(keyB, opt);
      expect(resB1.ok).toBe(true);
    });
  });

  describe("Aturan Login 5x per 15 Menit (Email + IP)", () => {
    beforeEach(() => {
      clearInMemoryRateLimits();
    });

    it("harus menormalisasi email (lowercase & trim) dan membangun format key yang tepat", () => {
      const key1 = buildLoginRateLimitKey("  ADMIN@RentalMotor.COM  ", " 192.168.1.1 ");
      const key2 = buildLoginRateLimitKey("admin@rentalmotor.com", "192.168.1.1");
      expect(key1).toBe("login:admin@rentalmotor.com:192.168.1.1");
      expect(key1).toBe(key2);
    });

    it("harus membedakan kombinasi email sama dengan IP berbeda", async () => {
      const email = "owner@rental.test";
      const ip1 = "10.0.0.1";
      const ip2 = "10.0.0.2";

      // Habiskan kuota ip1
      for (let i = 0; i < 5; i++) {
        await checkLoginRateLimit(email, ip1);
      }
      const blockedIp1 = await checkLoginRateLimit(email, ip1);
      expect(blockedIp1.ok).toBe(false);

      // ip2 dengan email yang sama harus tetap diizinkan
      const allowedIp2 = await checkLoginRateLimit(email, ip2);
      expect(allowedIp2.ok).toBe(true);
    });

    it("harus menolak percobaan ke-6 dalam 15 menit dengan pesan 'Terlalu banyak percobaan, coba lagi nanti'", async () => {
      const email = "staff@rental.test";
      const ip = "192.168.1.100";

      // 5 percobaan pertama harus lolos
      for (let i = 1; i <= 5; i++) {
        const attempt = await checkLoginRateLimit(email, ip);
        expect(attempt.ok).toBe(true);
        expect(attempt.remaining).toBe(LOGIN_RATE_LIMIT_CONFIG.limit - i);
      }

      // Percobaan ke-6 harus ditolak
      const attempt6 = await checkLoginRateLimit(email, ip);
      expect(attempt6.ok).toBe(false);
      expect(attempt6.remaining).toBe(0);
      expect(attempt6.message).toBe(LOGIN_RATE_LIMIT_MESSAGE);
      expect(attempt6.message).toBe("Terlalu banyak percobaan, coba lagi nanti");

      // Percobaan ke-7 juga tetap ditolak
      const attempt7 = await checkLoginRateLimit(email, ip);
      expect(attempt7.ok).toBe(false);
      expect(attempt7.message).toBe("Terlalu banyak percobaan, coba lagi nanti");
    });

    it("harus mengizinkan login kembali setelah window 15 menit berakhir", async () => {
      const email = "reset-test@rental.test";
      const ip = "192.168.1.200";
      const startTime = 1700000000000;

      // Habiskan 5 percobaan pada startTime
      for (let i = 0; i < 5; i++) {
        const res = await checkLoginRateLimit(email, ip, startTime + i * 1000);
        expect(res.ok).toBe(true);
      }

      // Percobaan ke-6 pada menit ke-14 (840 detik) harus ditolak
      const resBlocked = await checkLoginRateLimit(email, ip, startTime + 14 * 60 * 1000);
      expect(resBlocked.ok).toBe(false);
      expect(resBlocked.message).toBe(LOGIN_RATE_LIMIT_MESSAGE);

      // Percobaan ke-7 setelah 15 menit (misal menit ke-16 = 960 detik) harus diizinkan kembali
      const resAllowed = await checkLoginRateLimit(email, ip, startTime + 16 * 60 * 1000);
      expect(resAllowed.ok).toBe(true);
      expect(resAllowed.remaining).toBe(4);
    });
  });

  describe("Server Action loginAction Rate Limit", () => {
    beforeEach(() => {
      clearInMemoryRateLimits();
    });

    it("harus menolak percobaan ke-6 pada Server Action dengan pesan error 'Terlalu banyak percobaan, coba lagi nanti'", async () => {
      const email = "action-test@rental.test";
      const ip = "172.16.0.1";

      // 5 percobaan pertama
      for (let i = 0; i < 5; i++) {
        await checkLoginRateLimit(email, ip);
      }

      // Percobaan ke-6 via loginAction harus langsung ditolak oleh rate limit
      const result = await loginAction({ email, password: "CorrectPassword123!" }, ip);
      expect(result.success).toBe(false);
      expect(result.message).toBe("Terlalu banyak percobaan, coba lagi nanti");
      expect(result.error).toBe("Terlalu banyak percobaan, coba lagi nanti");
    });
  });

  describe("Helper getClientIp", () => {
    it("harus mengekstrak IP dari x-forwarded-for jika tersedia", () => {
      const headers = new Headers({ "x-forwarded-for": "203.0.113.195, 70.41.3.18" });
      expect(getClientIp(headers)).toBe("203.0.113.195");
    });

    it("harus mengekstrak IP dari x-real-ip jika x-forwarded-for tidak ada", () => {
      const headers = new Headers({ "x-real-ip": "198.51.100.1" });
      expect(getClientIp(headers)).toBe("198.51.100.1");
    });

    it("harus mengekstrak IP dari cf-connecting-ip jika header lain tidak ada", () => {
      const headers = new Headers({ "cf-connecting-ip": "104.16.132.229" });
      expect(getClientIp(headers)).toBe("104.16.132.229");
    });

    it("harus fallback ke '127.0.0.1' jika tidak ada header IP yang disediakan", () => {
      expect(getClientIp(null)).toBe("127.0.0.1");
      expect(getClientIp(new Headers())).toBe("127.0.0.1");
    });
  });
});
