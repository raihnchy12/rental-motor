import bcrypt from "bcryptjs";

/**
 * Hash password menggunakan bcrypt dengan cost 12.
 * Minimal panjang password 12 karakter.
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  if (!plainPassword || plainPassword.length < 12) {
    throw new Error("Password minimal 12 karakter");
  }
  return bcrypt.hash(plainPassword, 12);
}

/**
 * Verifikasi password plaintext dengan hash bcrypt.
 * Menangani edge case string kosong atau input tidak valid secara aman tanpa crash.
 *
 * @param plainPassword Password plaintext yang dimasukkan pengguna
 * @param hashedPassword Hash bcrypt dari database
 * @returns boolean `true` jika cocok, `false` jika salah atau format tidak valid
 */
export async function verifyPassword(
  plainPassword: string,
  hashedPassword: string
): Promise<boolean> {
  if (
    typeof plainPassword !== "string" ||
    typeof hashedPassword !== "string" ||
    plainPassword.length === 0 ||
    hashedPassword.length === 0
  ) {
    return false;
  }

  try {
    return await bcrypt.compare(plainPassword, hashedPassword);
  } catch {
    return false;
  }
}
