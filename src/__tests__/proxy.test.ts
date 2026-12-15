/**
 * Unit tests for the pure path-classification helpers in src/proxy.ts
 * (#308 follow-up: guard the Edge→Node proxy rename against regressions in
 * the auth/locale routing decisions, since the file itself has no DB/network
 * dependency to mock).
 *
 * Run with: `npx tsx src/__tests__/proxy.test.ts`
 */

import {
  isPublicPath,
  isAdminPath,
  isPortalPath,
  isApiPath,
  extractLocale,
  getLocalizedSignInUrl,
} from "../proxy";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void) {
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

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function runTests() {
  console.log("\nRunning proxy path-classification tests…\n");

  // ── isPublicPath ──────────────────────────────────────────────────────

  await test("isPublicPath allows localized auth pages", () => {
    assert(isPublicPath("/pt/auth/signin"), "/pt/auth/signin should be public");
    assert(isPublicPath("/en/auth/verify"), "/en/auth/verify should be public");
  });

  await test("isPublicPath allows the un-localized /auth/* NextAuth redirect target", () => {
    assert(isPublicPath("/auth/verify"), "/auth/verify should be public");
  });

  await test("isPublicPath allows the NextAuth API routes, webhooks and health check", () => {
    assert(
      isPublicPath("/api/auth/session"),
      "/api/auth/session should be public",
    );
    assert(
      isPublicPath("/api/webhooks/resend"),
      "/api/webhooks/resend should be public",
    );
    assert(isPublicPath("/api/health"), "/api/health should be public");
  });

  await test("isPublicPath rejects protected pages", () => {
    assert(!isPublicPath("/pt/admin"), "/pt/admin should not be public");
    assert(!isPublicPath("/pt/units"), "/pt/units should not be public");
    assert(!isPublicPath("/"), "/ should not be public");
  });

  // ── isAdminPath / isPortalPath ───────────────────────────────────────

  await test("isAdminPath matches localized admin routes only", () => {
    assert(isAdminPath("/pt/admin"), "/pt/admin should be an admin path");
    assert(
      isAdminPath("/en/admin/settings"),
      "/en/admin/settings should be an admin path",
    );
    assert(!isAdminPath("/admin"), "/admin without locale should not match");
    assert(
      !isAdminPath("/pt/portal"),
      "/pt/portal should not be an admin path",
    );
  });

  await test("isPortalPath matches localized portal routes only", () => {
    assert(isPortalPath("/pt/portal"), "/pt/portal should be a portal path");
    assert(
      isPortalPath("/en/portal/tickets"),
      "/en/portal/tickets should be a portal path",
    );
    assert(!isPortalPath("/pt/admin"), "/pt/admin should not be a portal path");
  });

  // ── isApiPath ─────────────────────────────────────────────────────────

  await test("isApiPath matches only /api/* paths", () => {
    assert(isApiPath("/api/health"), "/api/health should be an API path");
    assert(!isApiPath("/pt/units"), "/pt/units should not be an API path");
  });

  // ── extractLocale ─────────────────────────────────────────────────────

  await test("extractLocale reads the locale prefix", () => {
    assert(extractLocale("/pt/admin") === "pt", "should extract 'pt'");
    assert(extractLocale("/en/portal") === "en", "should extract 'en'");
  });

  await test("extractLocale falls back to the default locale when unprefixed", () => {
    assert(
      extractLocale("/") === "pt",
      "'/' should fall back to default locale 'pt'",
    );
    assert(
      extractLocale("/api/health") === "pt",
      "'/api/health' should fall back to default locale 'pt'",
    );
  });

  // ── getLocalizedSignInUrl ────────────────────────────────────────────

  await test("getLocalizedSignInUrl builds a localized sign-in URL with callbackUrl", () => {
    const request = {
      url: "http://localhost:3000/pt/admin",
      nextUrl: { pathname: "/pt/admin" },
    } as unknown as Parameters<typeof getLocalizedSignInUrl>[0];
    const url = getLocalizedSignInUrl(request, "pt");
    assert(
      url.startsWith("http://localhost:3000/pt/auth/signin"),
      `should target the localized sign-in page, got: ${url}`,
    );
    assert(
      url.includes("callbackUrl=%2Fpt%2Fadmin"),
      `should preserve the original path as callbackUrl, got: ${url}`,
    );
  });

  // ── Summary ───────────────────────────────────────────────────────────

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unexpected test runner error:", err);
  process.exit(1);
});
