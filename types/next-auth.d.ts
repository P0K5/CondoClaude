import type { UserRole } from "@prisma/client";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: UserRole;
      locale: string;
      condominiumId?: string;
    };
  }
  interface User {
    role?: UserRole;
    locale?: string;
    condominiumId?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    role?: UserRole;
    locale?: string;
    condominiumId?: string;
  }
}
