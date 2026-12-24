/**
 * Unit tests for ../access.ts — the email templates page's (#65) access
 * decision, extracted specifically so this auth/role check is testable
 * without rendering the async server page component.
 *
 * Run with: `npx tsx app/[locale]/(admin)/settings/email-templates/__tests__/access.test.ts`
 * Each test function returns on pass, throws on failure.
 */

import { resolveEmailTemplatesPageAccess } from "../access";

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  FAIL  ${name}\n         ${msg}`);
    failed++;
  }
}

function assertEqual(actual: unknown, expected: unknown, message: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`${message}\n  expected: ${e}\n  actual:   ${a}`);
  }
}

console.log("\nRunning email-templates access tests...\n");

test("redirects to sign-in when there is no session", () => {
  assertEqual(
    resolveEmailTemplatesPageAccess(null),
    { action: "redirect", href: "/auth/signin" },
    "Expected a sign-in redirect for a null session",
  );
});

test("redirects to sign-in when the session has no condominiumId", () => {
  assertEqual(
    resolveEmailTemplatesPageAccess({
      user: { role: "ADMIN", condominiumId: null },
    }),
    { action: "redirect", href: "/auth/signin" },
    "Expected a sign-in redirect when condominiumId is missing",
  );
});

test("redirects a non-ADMIN authenticated user to AccessDenied", () => {
  for (const role of ["OWNER", "TENANT", "VIEWER"]) {
    assertEqual(
      resolveEmailTemplatesPageAccess({
        user: { role, condominiumId: "condo-1" },
      }),
      {
        action: "redirect",
        href: { pathname: "/auth/error", query: { error: "AccessDenied" } },
      },
      `Expected AccessDenied redirect for role ${role}`,
    );
  }
});

test("allows an authenticated ADMIN with a condominiumId", () => {
  assertEqual(
    resolveEmailTemplatesPageAccess({
      user: { role: "ADMIN", condominiumId: "condo-1" },
    }),
    { action: "allow" },
    "Expected ADMIN with a condominiumId to be allowed",
  );
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
