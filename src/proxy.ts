// IMPORTANT (#308): this file must be named `proxy.ts`, not `middleware.ts`.
// Verified against Next 16.2.1: a file named `proxy` routes straight to the
// Node.js server bundle unconditionally (next/dist/build/entries.js,
// runDependingOnPageType → isProxyFile → onServer); `middleware` still
// defaults to the Edge runtime, which can't load `auth()` below (it pulls in
// `lib/auth.ts`'s PrismaAdapter, and Prisma/the adapter need Node's
// `crypto`). Renaming this back to `middleware.ts` reintroduces the "edge
// runtime does not support Node.js 'crypto' module" 500 on every request.
// A future Next major/minor could change this routing — re-check
// next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md and
// the Smoke CI job (which would start failing) before upgrading.
import { auth } from "@/lib/auth";
import createIntlMiddleware from "next-intl/middleware";
import { routing } from "./routing";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { NextAuthRequest } from "next-auth";
import type { UserRole } from "@prisma/client";

const intlMiddleware = createIntlMiddleware(routing);

const PUBLIC_PATH_PATTERNS = [
  /^\/[a-z]{2}\/auth(\/.*)?$/,
  /^\/auth(\/.*)?$/,
  /^\/api\/auth(\/.*)?$/,
  /^\/api\/webhooks(\/.*)?$/,
  /^\/api\/health$/,
];

// Exported for unit testing (src/__tests__/proxy.test.ts) — pure functions,
// no behaviour change from exporting them.
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATH_PATTERNS.some((p) => p.test(pathname));
}

export function isAdminPath(pathname: string): boolean {
  return /^\/[a-z]{2}\/admin(\/.*)?$/.test(pathname);
}

export function isPortalPath(pathname: string): boolean {
  return /^\/[a-z]{2}\/portal(\/.*)?$/.test(pathname);
}

export function isApiPath(pathname: string): boolean {
  return pathname.startsWith("/api/");
}

export function getLocalizedSignInUrl(
  request: NextRequest,
  locale: string,
): string {
  const url = new URL(`/${locale}/auth/signin`, request.url);
  url.searchParams.set("callbackUrl", request.nextUrl.pathname);
  return url.toString();
}

export function extractLocale(pathname: string): string {
  const m = pathname.match(/^\/([a-z]{2})(\/|$)/);
  return m?.[1] ?? routing.defaultLocale;
}

// Exported for unit testing (src/__tests__/proxy.test.ts) — this is the
// actual routing/auth decision logic; `auth()` below just supplies `req.auth`
// from the session cookie before calling it. A test that calls this function
// directly with a fake `NextAuthRequest` exercises the same role checks and
// redirects that run in production, so it fails if a future edit drops the
// admin/portal role check or the `/auth/*` locale-redirect branch.
export function proxyHandler(
  req: NextAuthRequest,
): Response | Promise<Response> {
  const { pathname } = req.nextUrl;
  const token = req.auth;

  // NextAuth redirects to /auth/... without locale prefix (e.g. /auth/verify after email submit).
  // Explicitly redirect to the localized path so Next.js can find the page.
  if (pathname.startsWith("/auth/") && !pathname.match(/^\/[a-z]{2}\/auth/)) {
    const localeCookie = req.cookies.get("NEXT_LOCALE")?.value;
    const locale =
      localeCookie &&
      (routing.locales as readonly string[]).includes(localeCookie)
        ? localeCookie
        : routing.defaultLocale;
    const target = new URL(
      `/${locale}${pathname}${req.nextUrl.search}`,
      req.url,
    );
    return NextResponse.redirect(target);
  }

  // Always run intlMiddleware for non-API paths to handle locale extraction and translation loading
  if (!isApiPath(pathname)) {
    // Check auth AFTER intlMiddleware sets up i18n
    if (isPublicPath(pathname)) {
      return intlMiddleware(req as unknown as NextRequest);
    }

    const locale = extractLocale(pathname);

    if (!token) {
      return NextResponse.redirect(
        getLocalizedSignInUrl(req as unknown as NextRequest, locale),
      );
    }

    const role = (token.user as { role?: UserRole } | undefined)?.role;

    if (isAdminPath(pathname) && role !== "ADMIN") {
      return NextResponse.redirect(
        new URL(`/${locale}/auth/error?error=AccessDenied`, req.url),
      );
    }

    if (
      isPortalPath(pathname) &&
      role !== "OWNER" &&
      role !== "TENANT" &&
      role !== "ADMIN"
    ) {
      return NextResponse.redirect(
        new URL(`/${locale}/auth/error?error=AccessDenied`, req.url),
      );
    }

    return intlMiddleware(req as unknown as NextRequest);
  }

  // API path handling
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.next();
}

export default auth(proxyHandler) as (
  req: NextRequest,
) => Response | Promise<Response>;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
