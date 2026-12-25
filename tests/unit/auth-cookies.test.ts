import { describe, it, expect } from "vitest";
import { authConfig, getSessionCookieConfig } from "@/auth/config";

describe("Konfigurasi Cookie Sesi Auth.js v5 (AUTH-007)", () => {
  it("harus menyertakan konfigurasi sessionToken dengan httpOnly true dan sameSite lax", () => {
    const sessionTokenConfig = authConfig.cookies?.sessionToken;
    expect(sessionTokenConfig).toBeDefined();

    const options = sessionTokenConfig?.options;
    expect(options).toBeDefined();
    expect(options?.httpOnly).toBe(true);
    expect(options?.sameSite).toBe("lax");
    expect(options?.path).toBe("/");
  });

  describe("getSessionCookieConfig - Pengujian Berbasis Environment", () => {
    it("harus mengaktifkan secure=true dan prefix '__Secure-' saat berjalan di production", () => {
      const prodConfig = getSessionCookieConfig(true);

      expect(prodConfig.name).toBe("__Secure-authjs.session-token");
      expect(prodConfig.options.secure).toBe(true);
      expect(prodConfig.options.httpOnly).toBe(true);
      expect(prodConfig.options.sameSite).toBe("lax");
      expect(prodConfig.options.path).toBe("/");
    });

    it("harus menyetel secure=false dan tanpa prefix '__Secure-' saat di development/local", () => {
      const devConfig = getSessionCookieConfig(false);

      expect(devConfig.name).toBe("authjs.session-token");
      expect(devConfig.options.secure).toBe(false);
      expect(devConfig.options.httpOnly).toBe(true);
      expect(devConfig.options.sameSite).toBe("lax");
      expect(devConfig.options.path).toBe("/");
    });
  });
});
