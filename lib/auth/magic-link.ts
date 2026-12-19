import { randomBytes } from "crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Generate a magic link token and return the full magic link URL.
 * The token is stored in VerificationToken table with 24-hour expiration.
 * Used for account activation emails (Welcome, password reset, etc).
 */
export async function generateMagicLinkUrl(
  prisma: PrismaClient,
  email: string,
): Promise<string> {
  // Generate a secure random token (Auth.js default: 32 bytes hex = 64 chars)
  const token = randomBytes(32).toString("hex");

  // 24 hours from now (same as Auth.js email provider default)
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);

  // Store the token
  await prisma.verificationToken.create({
    data: {
      identifier: email,
      token,
      expires,
    },
  });

  // Build the magic link URL
  const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  const normalizedBase = baseUrl.replace(/\/$/, "");
  const magicLinkUrl = `${normalizedBase}/api/auth/callback/email?token=${token}&email=${encodeURIComponent(email)}`;

  return magicLinkUrl;
}

/**
 * Returns the magic link expiration time in hours (for display in email templates).
 */
export function getMagicLinkExpirationHours(): number {
  return 24;
}
