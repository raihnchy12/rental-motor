import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { verifyTurnstile } from "@/lib/turnstile";

describe("verifyTurnstile (BKG-009)", () => {
  const originalEnv = process.env.TURNSTILE_SECRET_KEY;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret-key";
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.TURNSTILE_SECRET_KEY;
    } else {
      process.env.TURNSTILE_SECRET_KEY = originalEnv;
    }
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  it("mengembalikan false jika token kosong dan TIDAK memanggil API", async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await verifyTurnstile("");
    expect(result).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("mengembalikan false jika token hanya spasi dan TIDAK memanggil API", async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await verifyTurnstile("   ");
    expect(result).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("mengembalikan false jika TURNSTILE_SECRET_KEY belum diatur", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    const result = await verifyTurnstile("any-token");
    expect(result).toBe(false);
  });

  it("mengembalikan true jika Cloudflare merespons success: true", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    }) as unknown as typeof fetch;

    const result = await verifyTurnstile("valid-token");
    expect(result).toBe(true);
  });

  it("mengembalikan false jika Cloudflare merespons success: false", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        "error-codes": ["invalid-input-response"],
      }),
    }) as unknown as typeof fetch;

    const result = await verifyTurnstile("invalid-token");
    expect(result).toBe(false);
  });

  it("mengembalikan false jika Cloudflare mengembalikan HTTP error", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    }) as unknown as typeof fetch;

    const result = await verifyTurnstile("any-token");
    expect(result).toBe(false);
  });

  it("mengembalikan false jika fetch timeout (AbortError)", async () => {
    const abortError = Object.assign(new Error("Aborted"), {
      name: "AbortError",
    });
    global.fetch = vi.fn().mockRejectedValue(abortError) as unknown as typeof fetch;

    const result = await verifyTurnstile("any-token");
    expect(result).toBe(false);
  });

  it("mengembalikan false jika fetch throws network error", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("Network error")) as unknown as typeof fetch;

    const result = await verifyTurnstile("any-token");
    expect(result).toBe(false);
  });

  it("mengembalikan false jika response body bukan JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => {
        throw new SyntaxError("Unexpected token < in JSON at position 0");
      },
    }) as unknown as typeof fetch;

    const result = await verifyTurnstile("any-token");
    expect(result).toBe(false);
  });
});
