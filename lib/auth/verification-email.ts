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
  | { kind: "plain" }
  | { kind: "skip" };

/**
 * A user who has never signed in before (`lastLoginAt` is still null — set
 * exclusively by lib/auth.ts's `jwt` callback, on sign-in) is activating
 * their account for the first time via this magic link: send the branded
 * Welcome template (#60/#92) instead of the plain sign-in email every
 * *returning* user gets. During E2E runs, skip sending the Welcome email
 * entirely (same intent as `sendMagicLinkEmail`'s own `E2E_TESTING` guard —
 * `services/email.service.ts`'s `sendEmail` has no such guard of its own,
 * so this path needs one here instead).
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

  if (!user || user.lastLoginAt !== null) {
    return { kind: "plain" };
  }

  if (process.env.E2E_TESTING === "true") {
    return { kind: "skip" };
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
      expiresIn: Math.max(1, Math.round(maxAgeSeconds / 3600)),
    },
  };
}
