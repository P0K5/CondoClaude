import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import type { NextAuthConfig } from "next-auth";
import type { UserRole } from "@prisma/client";
import { sendMagicLinkEmail } from "@/lib/auth/email";
import { rateLimitMagicLink } from "@/lib/auth/rate-limit";

const authConfig: NextAuthConfig = {
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
    verifyRequest: "/auth/verify",
  },
  providers: [
    {
      id: "email",
      type: "email",
      name: "Email",
      from: process.env.EMAIL_FROM ?? "noreply@condogest.app",
      server: {},
      maxAge: 24 * 60 * 60,
      sendVerificationRequest: async ({ identifier, url, provider }) => {
        await rateLimitMagicLink(identifier);
        await sendMagicLinkEmail({ to: identifier, url, from: provider.from as string });
      },
    },
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.userId = user.id;
        token.email = user.email ?? token.email;
        token.name = user.name ?? token.name;
      }
      // Always refresh from DB to ensure condominiumId and role are current.
      // (Avoids stale JWT when condominium is reassigned or user data changes.)
      const email = token.email as string | undefined;
      if (email) {
        const dbUser = await prisma.user.findUnique({
          where: { email },
          select: { id: true, role: true, locale: true, condominiumId: true, name: true, isActive: true },
        });
        if (dbUser) {
          token.userId = dbUser.id;
          token.role = dbUser.role as UserRole;
          token.locale = dbUser.locale;
          token.condominiumId = dbUser.condominiumId ?? undefined;
          if (dbUser.name) token.name = dbUser.name;
          if (trigger === "signIn") {
            await prisma.user.update({
              where: { id: dbUser.id },
              data: {
                lastLoginAt: new Date(),
                ...(dbUser.isActive === false ? { isActive: true } : {}),
              },
            });
          }
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.userId as string;
        session.user.role = token.role as UserRole;
        session.user.locale = token.locale as string;
        session.user.condominiumId = token.condominiumId as string | undefined;
      }
      return session;
    },
    async redirect({ url, baseUrl }) {
      // Allow relative URLs and same-origin URLs from callbackUrl
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      if (new URL(url).origin === baseUrl) return url;
      return baseUrl;
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
export { authConfig };
