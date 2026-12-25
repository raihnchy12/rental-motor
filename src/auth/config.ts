import { type NextAuthConfig } from "next-auth";

/**
 * Helper untuk menghasilkan konfigurasi cookie sesi Auth.js v5.
 *
 * Mengatur atribut keamanan cookie sesi secara eksplisit:
 * - httpOnly: true (mencegah akses token dari client-side JavaScript untuk mitigasi XSS)
 * - sameSite: "lax" (mitigasi serangan CSRF sembari mengizinkan navigasi tautan top-level)
 * - secure: true di production, false di development/local (mencegah pemblokiran cookie saat diakses via http://localhost)
 *
 * @param isProduction Flag penentu apakah berjalan pada environment production.
 */
export function getSessionCookieConfig(
  isProduction: boolean = process.env.NODE_ENV === "production"
) {
  const cookiePrefix = isProduction ? "__Secure-" : "";
  return {
    name: `${cookiePrefix}authjs.session-token`,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      path: "/",
      secure: isProduction,
    },
  };
}

export const authConfig = {
  pages: {
    signIn: "/admin/login",
  },
  useSecureCookies: process.env.NODE_ENV === "production",
  cookies: {
    sessionToken: getSessionCookieConfig(),
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const isOnAdmin = nextUrl.pathname.startsWith("/admin");
      const isLoginPage = nextUrl.pathname === "/admin/login";

      if (isOnAdmin && !isLoginPage) {
        if (isLoggedIn) return true;
        const loginUrl = new URL("/admin/login", nextUrl);
        loginUrl.searchParams.set("callbackUrl", nextUrl.pathname);
        return Response.redirect(loginUrl);
      }

      if (isLoginPage && isLoggedIn) {
        return Response.redirect(new URL("/admin/dashboard", nextUrl));
      }

      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "OWNER" | "STAFF";
      }
      return session;
    },
  },
  providers: [],
} satisfies NextAuthConfig;
