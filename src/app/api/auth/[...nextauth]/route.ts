import { handlers } from "@/auth";

/**
 * Auth.js v5 route handler untuk App Router.
 *
 * Endpoint yang di-expose:
 * - GET  /api/auth/session    → cek sesi aktif
 * - GET  /api/auth/csrf       → CSRF token
 * - GET  /api/auth/providers  → daftar provider
 * - POST /api/auth/callback/credentials → login
 * - POST /api/auth/signout    → logout
 */

export const { GET, POST } = handlers;
