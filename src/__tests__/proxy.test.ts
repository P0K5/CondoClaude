/**
 * Unit tests for src/proxy.ts (#308 follow-up): guard the Edge→Node proxy
 * rename and its auth/locale routing logic against regressions, since the
 * file itself has no DB/network dependency to mock.
 *
 * These exercise `proxyHandler` — the actual decision logic `auth()` wraps
 * to produce the default export — with a real `next/server` `NextRequest`
 * plus a fake `.auth` session, the same shape NextAuth attaches at runtime.
 * A future edit that drops the admin/portal role check, the `/auth/*`
 * locale-redirect branch, or renames this file back to `middleware.ts` (see
 * the module import below, and the `config.matcher` check) should fail one
 * of these.
 *
 * Import-time note: `../proxy` imports `@/lib/auth`, which constructs
 * `NextAuth(authConfig)` with `PrismaAdapter(prisma)` at module scope. That
 * currently works with zero environment variables set (verified with
 * `env -i npm run test:unit`, matching CI's `Unit tests` job exactly) because
 * `lib/prisma.ts` defers `DATABASE_URL` validation to first query and
 * `NextAuth()`'s constructor doesn't need `NEXTAUTH_SECRET` at import time.
 * If `lib/auth.ts` ever starts validating env eagerly at import, this test
 * file (and `npm run test:unit` in CI) would start failing without a DB —
 * worth remembering when touching that file.
 *
 * Run with: `npx tsx src/__tests__/proxy.test.ts`
 */

import { NextRequest } from "next/server";
import type { NextAuthRequest } from "next-auth";
import * as proxyModule from "../proxy";

const {
  isPublicPath,
  isAdminPath,
  isPortalPath,
  isApiPath,
  extractLocale,
  getLocalizedSignInUrl,
  proxyHandler,
  config,
} = proxyModule;

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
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

/** Builds a fake NextAuth-wrapped request: a real NextRequest (so
 * `nextUrl`/`cookies` behave exactly as in production) plus a `.auth`
 * session, which is what NextAuth's `auth()` HOF attaches before calling
 * the wrapped handler. */
function fakeRequest(
  url: string,
  opts: { auth?: { user: { role?: string } } | null; cookie?: string } = {},
): NextAuthRequest {
  const init = opts.cookie ? { headers: { cookie: opts.cookie } } : undefined;
  const req = new NextRequest(url, init);
  return Object.assign(req, {
    auth: opts.auth ?? null,
  }) as unknown as NextAuthRequest;
}

function locationOf(res: Response): string | null {
  return res.headers.get("location");
}

async function runTests() {
  console.log("\nRunning proxy tests…\n");

  // ── Module shape (regression guard for the #308 rename itself) ────────

  await test("the module has a default export (the proxy/middleware function)", () => {
    assert(
      typeof proxyModule.default === "function",
      "default export should be a function",
    );
  });

  await test("config.matcher is unchanged", () => {
    assert(
      Array.isArray(config.matcher) && config.matcher.length === 1,
      "matcher should be a single-entry array",
    );
    assert(
      config.matcher[0] ===
        "/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)",
      `matcher regex changed, got: ${config.matcher[0]}`,
    );
  });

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

  // ── proxyHandler: the actual request-handling logic ───────────────────

  await test("redirects the un-localized NextAuth /auth/* target using the NEXT_LOCALE cookie", async () => {
    const req = fakeRequest("http://localhost:3000/auth/verify", {
      cookie: "NEXT_LOCALE=en",
    });
    const res = await proxyHandler(req);
    assert(res.status === 307 || res.status === 308, "should be a redirect");
    assert(
      locationOf(res) === "http://localhost:3000/en/auth/verify",
      `should redirect to the localized path, got: ${locationOf(res)}`,
    );
  });

  await test("falls back to the default locale for /auth/* with no NEXT_LOCALE cookie", async () => {
    const req = fakeRequest("http://localhost:3000/auth/verify");
    const res = await proxyHandler(req);
    assert(
      locationOf(res) === "http://localhost:3000/pt/auth/verify",
      `should redirect to the default-locale path, got: ${locationOf(res)}`,
    );
  });

  await test("unauthenticated access to a protected page redirects to localized sign-in with callbackUrl", async () => {
    const req = fakeRequest("http://localhost:3000/pt/units");
    const res = await proxyHandler(req);
    const location = locationOf(res);
    assert(
      !!location && location.startsWith("http://localhost:3000/pt/auth/signin"),
      `should redirect to sign-in, got: ${location}`,
    );
    assert(
      location!.includes("callbackUrl=%2Fpt%2Funits"),
      `should preserve callbackUrl, got: ${location}`,
    );
  });

  await test("unauthenticated API request gets 401, not a redirect", async () => {
    const req = fakeRequest("http://localhost:3000/api/reports/balance");
    const res = await proxyHandler(req);
    assert(res.status === 401, `should be 401, got: ${res.status}`);
  });

  await test("authenticated non-ADMIN visiting an admin page is redirected to AccessDenied", async () => {
    const req = fakeRequest("http://localhost:3000/pt/admin", {
      auth: { user: { role: "VIEWER" } },
    });
    const res = await proxyHandler(req);
    const location = locationOf(res);
    assert(
      !!location && location.includes("/pt/auth/error?error=AccessDenied"),
      `VIEWER should be denied access to /pt/admin, got: ${location}`,
    );
  });

  await test("authenticated ADMIN can access an admin page (reaches intlMiddleware pass-through, not a redirect)", async () => {
    const req = fakeRequest("http://localhost:3000/pt/admin", {
      auth: { user: { role: "ADMIN" } },
    });
    const res = await proxyHandler(req);
    assert(
      res.status === 200,
      `ADMIN should reach the intlMiddleware pass-through (200), got: ${res.status}`,
    );
    assert(
      !locationOf(res),
      `ADMIN should not be redirected at all, got Location: ${locationOf(res)}`,
    );
  });

  await test("authenticated VIEWER visiting the portal is redirected to AccessDenied", async () => {
    const req = fakeRequest("http://localhost:3000/pt/portal", {
      auth: { user: { role: "VIEWER" } },
    });
    const res = await proxyHandler(req);
    const location = locationOf(res);
    assert(
      !!location && location.includes("/pt/auth/error?error=AccessDenied"),
      `VIEWER should be denied access to /pt/portal, got: ${location}`,
    );
  });

  await test("authenticated OWNER can access the portal (reaches intlMiddleware pass-through, not a redirect)", async () => {
    const req = fakeRequest("http://localhost:3000/pt/portal", {
      auth: { user: { role: "OWNER" } },
    });
    const res = await proxyHandler(req);
    assert(
      res.status === 200,
      `OWNER should reach the intlMiddleware pass-through (200), got: ${res.status}`,
    );
    assert(
      !locationOf(res),
      `OWNER should not be redirected at all, got Location: ${locationOf(res)}`,
    );
  });

  await test("public paths (e.g. the sign-in page) pass through without an auth check", async () => {
    const req = fakeRequest("http://localhost:3000/pt/auth/signin");
    const res = await proxyHandler(req);
    // No token, but a public path must not redirect to sign-in (that would
    // be a redirect loop) and must not 401.
    assert(res.status !== 401, "public path should not be rejected");
    const location = locationOf(res);
    assert(
      !location || !location.includes("/auth/signin"),
      `public path should not redirect to sign-in, got: ${location}`,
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
