"use server";

import { checkLoginRateLimit, getClientIpSafe, LOGIN_RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { signIn } from "@/auth";
import { AuthError, CredentialsSignin } from "next-auth";

export interface LoginActionResult {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Server Action untuk login admin dengan proteksi rate limit 5x per 15 menit.
 *
 * @param credentials Kredensial email dan password
 * @param clientIp Opsional alamat IP klien (berguna untuk pengujian atau proxy)
 */
export async function loginAction(
  credentials: { email: string; password: string },
  clientIp?: string
): Promise<LoginActionResult> {
  const ip = clientIp ?? (await getClientIpSafe());
  const check = await checkLoginRateLimit(credentials.email, ip);

  if (!check.ok) {
    return {
      success: false,
      message: LOGIN_RATE_LIMIT_MESSAGE,
      error: LOGIN_RATE_LIMIT_MESSAGE,
    };
  }

  try {
    await signIn("credentials", {
      email: credentials.email,
      password: credentials.password,
      redirect: false,
    });
    return {
      success: true,
    };
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      if (error.code === "rate_limit_exceeded") {
        return {
          success: false,
          message: LOGIN_RATE_LIMIT_MESSAGE,
          error: LOGIN_RATE_LIMIT_MESSAGE,
        };
      }
      return {
        success: false,
        message: "Email atau password salah.",
      };
    }
    if (error instanceof AuthError) {
      return {
        success: false,
        message: "Email atau password salah.",
      };
    }
    throw error;
  }
}

export async function logoutAction(): Promise<{ success: boolean }> {
  return {
    success: true,
  };
}
