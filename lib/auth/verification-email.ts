import type { PrismaClient } from "@prisma/client";
import type { WelcomeEmailData } from "@/services/email.service";

/**
 * What `sendVerificationRequest` (lib/auth.ts) should do for a given
 * magic-link send. Extracted into a plain, importable function — not a
 * closure inside the NextAuth config — specifically so it's unit-testable:
 * `jest.setup.ts` globally stubs `@/lib/auth` (`authConfig: {}`) for every
 * other test file's convenience, which would make the decision logic itself
 * untestable if it stayed inline there.
 */
export type VerificationEmailPlan =
  | {
      kind: "welcome";
      recipientId: string;
      condominiumId: string;
      data: WelcomeEmailData;
    }
  | { kind: "plain" };

/**
 * A user who has never signed in before (`lastLoginAt` is still null — set
 * exclusively by lib/auth.ts's `jwt` callback, on sign-in) is activating
 * their account for the first time via this magic link: send the branded
 * Welcome template (#60/#92) instead of the plain sign-in email every
 * *returning* user gets. During E2E runs, always resolve to `"plain"`
 * regardless of `lastLoginAt` — `sendMagicLinkEmail` (lib/auth/email.ts)
 * already has its own `E2E_TESTING` guard that no-ops before calling
 * Resend, so every user (first-time or returning) ends up on that same,
 * already-proven-safe path during E2E, rather than this module having a
 * second, separate "don't actually send" mechanism of its own.
 */
export async function resolveVerificationEmailPlan(
  prisma: PrismaClient,
  identifier: string,
  magicLinkUrl: string,
  maxAgeSeconds: number,
): Promise<VerificationEmailPlan> {
  const user = await prisma.user.findUnique({
    where: { email: identifier },
    select: {
      id: true,
      name: true,
      lastLoginAt: true,
      condominiumId: true,
      ownedUnits: {
        select: { identifier: true },
        orderBy: { identifier: "asc" },
        take: 1,
      },
      tenantUnit: { select: { identifier: true } },
    },
  });

  if (
    !user ||
    user.lastLoginAt !== null ||
    process.env.E2E_TESTING === "true"
  ) {
    return { kind: "plain" };
  }

  const condominium = await prisma.condominium.findUnique({
    where: { id: user.condominiumId },
    select: { name: true, address: true },
  });

  return {
    kind: "welcome",
    recipientId: user.id,
    condominiumId: user.condominiumId,
    data: {
      recipientName: user.name,
      unitIdentifier:
        user.tenantUnit?.identifier ?? user.ownedUnits[0]?.identifier ?? "—",
      // "—" (not an English word like "Condominium") since Welcome.tsx
      // renders this same value in both the PT and EN halves of the email —
      // only reachable if condominiumId pointed at a deleted/missing
      // Condominium row, which the schema's FK makes vanishingly unlikely.
      condominiumName: condominium?.name ?? "—",
      condominiumAddress: condominium?.address ?? undefined,
      magicLinkUrl,
      // floor, not round: rounding up (e.g. 5400s -> "2 hours") would
      // overstate the actual expiry ("expires in 2 hours" when it's really
      // 1.5h) — the wrong direction for a user-facing deadline claim.
      expiresIn: Math.max(1, Math.floor(maxAgeSeconds / 3600)),
    },
  };
}
