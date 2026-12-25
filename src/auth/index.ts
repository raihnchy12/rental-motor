import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { serverEnv } from "@/lib/env";
import { verifyPassword, hashPassword } from "@/lib/password";
import { checkLoginRateLimit, getClientIpSafe } from "@/lib/rate-limit";
import { authConfig } from "./config";

export class LoginRateLimitError extends CredentialsSignin {
  code = "rate_limit_exceeded";
}

const credentialsSchema = z.object({
  email: z.string().email("Email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
});

let dummyHashCache: string | null = null;
async function getDummyHash(): Promise<string> {
  if (!dummyHashCache) {
    dummyHashCache = await hashPassword("__dummy_password_for_timing_mitigation__");
  }
  return dummyHashCache;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  secret: serverEnv.AUTH_SECRET,
  trustHost: true,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials, req) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;

        // Rate limiting login: 5 percobaan per 15 menit per kombinasi email + IP
        const clientIp = await getClientIpSafe(req instanceof Request ? req : undefined);
        const rateCheck = await checkLoginRateLimit(email, clientIp);

        if (!rateCheck.ok) {
          throw new LoginRateLimitError();
        }

        const user = await prisma.user.findUnique({
          where: { email: email.trim().toLowerCase() },
        });

        const hash = user?.passwordHash ?? (await getDummyHash());
        const passwordMatch = await verifyPassword(password, hash);

        if (!user || !passwordMatch) return null;

        return { id: user.id, email: user.email, name: user.nama, role: user.role };
      },
    }),
  ],
});
