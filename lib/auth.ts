import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import type { NextAuthConfig } from "next-auth";
import type { UserRole } from "@prisma/client";
import { sendMagicLinkEmail } from "@/lib/auth/email";
import { rateLimitMagicLink } from "@/lib/auth/rate-limit";
import { sendEmail } from "@/services/email.service";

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

        // A user who has never signed in before (lastLoginAt is still null —
        // set exclusively by the jwt callback above, on sign-in) is a
        // brand-new invite activating their account for the first time:
        // send the branded Welcome template (#60/#92) instead of the plain
        // sign-in email every *returning* user gets. `url` is Auth.js's own,
        // already-hashed-and-stored verification link — never regenerate a
        // token by hand here (see git history on #92 for why that breaks).
        const user = await prisma.user.findUnique({
          where: { email: identifier },
          select: {
            id: true,
            name: true,
            lastLoginAt: true,
            condominiumId: true,
            ownedUnits: { select: { identifier: true }, take: 1 },
            tenantUnit: { select: { identifier: true } },
          },
        });

        if (user && user.lastLoginAt === null) {
          if (process.env.E2E_TESTING === "true") return;

          const condominium = await prisma.condominium.findUnique({
            where: { id: user.condominiumId },
            select: { name: true, address: true },
          });

          await sendEmail(prisma, {
            to: identifier,
            template: "WELCOME",
            locale: "pt", // Welcome is bilingual (PT+EN) — locale is unused by it
            condominiumId: user.condominiumId,
            recipientId: user.id,
            data: {
              recipientName: user.name,
              unitIdentifier:
                user.tenantUnit?.identifier ??
                user.ownedUnits[0]?.identifier ??
                "—",
              condominiumName: condominium?.name ?? "Condominium",
              condominiumAddress: condominium?.address ?? undefined,
              magicLinkUrl: url,
              expiresIn: (provider.maxAge ?? 24 * 60 * 60) / 3600,
            },
          });
          return;
        }

        await sendMagicLinkEmail({
          to: identifier,
          url,
          from: provider.from as string,
        });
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
          select: {
            id: true,
            role: true,
            locale: true,
            condominiumId: true,
            name: true,
            isActive: true,
          },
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
