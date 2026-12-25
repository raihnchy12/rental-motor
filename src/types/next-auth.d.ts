import { type DefaultSession } from "next-auth";

/**
 * Type augmentation untuk Auth.js v5 beta.
 *
 * Augmentasi ganda (next-auth/jwt + @auth/core/jwt) karena di next-auth
 * v5 beta, JWT type di-re-export dari @auth/core/jwt dan kadang augmentation
 * di satu path saja tidak ke-merge dengan yang lain.
 */
declare module "next-auth" {
  interface User {
    role: "OWNER" | "STAFF";
  }

  interface Session {
    user: {
      id: string;
      role: "OWNER" | "STAFF";
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: "OWNER" | "STAFF";
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id: string;
    role: "OWNER" | "STAFF";
  }
}
