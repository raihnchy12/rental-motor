import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "../../src/lib/password";

describe("Password Hashing & Verification (AUTH-008)", () => {
  describe("hashPassword", () => {
    it("harus menolak password kurang dari 12 karakter atau string kosong", async () => {
      await expect(hashPassword("pendek")).rejects.toThrow("Password minimal 12 karakter");
      await expect(hashPassword("")).rejects.toThrow("Password minimal 12 karakter");
    });

    it("harus menghasilkan hash yang berbeda untuk password yang sama (salt acak unik)", async () => {
      const password = "PasswordSangatAman123!";
      const hash1 = await hashPassword(password);
      const hash2 = await hashPassword(password);
      expect(hash1).not.toBe(hash2);
    });
  });

  describe("verifyPassword", () => {
    it("harus mengembalikan true ketika password plain-text cocok dengan hasil hash", async () => {
      const password = "PasswordSangatAman123!";
      const hash = await hashPassword(password);
      const isValid = await verifyPassword(password, hash);
      expect(isValid).toBe(true);
    });

    it("harus mengembalikan false ketika password salah atau tidak cocok dengan hash", async () => {
      const password = "PasswordSangatAman123!";
      const hash = await hashPassword(password);
      const isValid = await verifyPassword("PasswordSalah123!", hash);
      expect(isValid).toBe(false);
    });

    it("harus menangani edge case input string kosong secara aman dan mengembalikan false", async () => {
      const password = "PasswordSangatAman123!";
      const validHash = await hashPassword(password);

      // Password kosong
      expect(await verifyPassword("", validHash)).toBe(false);
      // Hash kosong
      expect(await verifyPassword(password, "")).toBe(false);
      // Keduanya kosong
      expect(await verifyPassword("", "")).toBe(false);
    });

    it("harus menangani edge case hash tidak valid (malformed hash) tanpa melempar uncaught error", async () => {
      const password = "PasswordSangatAman123!";
      expect(await verifyPassword(password, "invalid-malformed-hash-123")).toBe(false);
      expect(await verifyPassword(password, "$2a$12$invalid")).toBe(false);
    });

    it("harus menangani edge case input non-string secara aman tanpa crash", async () => {
      const password = "PasswordSangatAman123!";
      const validHash = await hashPassword(password);

      expect(await verifyPassword(null as unknown as string, validHash)).toBe(false);
      expect(await verifyPassword(undefined as unknown as string, validHash)).toBe(false);
      expect(await verifyPassword(password, null as unknown as string)).toBe(false);
      expect(await verifyPassword(password, undefined as unknown as string)).toBe(false);
    });
  });
});
