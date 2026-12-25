const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 3000;

/**
 * Verifikasi token Cloudflare Turnstile (server-side).
 *
 * - Timeout 3 detik (AbortController).
 * - Gagal / timeout / error jaringan → return false.
 * - Pemanggil (createBooking) wajib return `{ ok: false, error: "CAPTCHA_GAGAL" }`.
 *
 * Dev/test: gunakan test secret key Cloudflare di `.env.local`:
 *   TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
 * (selalu lolos di environment test).
 *
 * Production: WAJIB pakai secret key asli dari Cloudflare dashboard.
 *
 * @param token Token dari widget Turnstile
 * @param ip IP pengguna (opsional, untuk validasi tambahan di Cloudflare)
 */
export async function verifyTurnstile(token: string, ip?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;

  if (!secret) {
    console.error("[turnstile] TURNSTILE_SECRET_KEY belum diatur di environment");
    return false;
  }

  if (!token || token.trim() === "") {
    return false;
  }

  const body = new URLSearchParams({
    secret,
    response: token,
  });
  if (ip) body.append("remoteip", ip);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      signal: controller.signal,
    });

    if (!res.ok) {
      console.error(`[turnstile] Cloudflare API HTTP ${res.status}`);
      return false;
    }

    const data = (await res.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };

    if (data.success !== true) {
      console.warn("[turnstile] Verification failed:", data["error-codes"]);
      return false;
    }

    return true;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      console.error("[turnstile] Verification timeout (>3s)");
    } else {
      console.error("[turnstile] Verification error:", error);
    }
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}
