import { auth } from "@/lib/auth";
import createIntlMiddleware from "next-intl/middleware";
import { routing } from "./routing";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";

const intlMiddleware = createIntlMiddleware(routing);

const PUBLIC_PATH_PATTERNS = [
  /^\/[a-z]{2}\/auth(\/.*)?$/,
  /^\/auth(\/.*)?$/,
  /^\/api\/auth(\/.*)?$/,
  /^\/api\/webhooks(\/.*)?$/,
  /^\/api\/health$/,
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATH_PATTERNS.some((p) => p.test(pathname));
}

function isAdminPath(pathname: string): boolean {
  return /^\/[a-z]{2}\/admin(\/.*)?$/.test(pathname);
}

function isPortalPath(pathname: string): boolean {
  return /^\/[a-z]{2}\/portal(\/.*)?$/.test(pathname);
}

function isApiPath(pathname: string): boolean {
  return pathname.startsWith("/api/");
}

function getLocalizedSignInUrl(request: NextRequest, locale: string): string {
  const url = new URL(`/${locale}/auth/signin`, request.url);
  url.searchParams.set("callbackUrl", request.nextUrl.pathname);
  return url.toString();
}

function extractLocale(pathname: string): string {
  const m = pathname.match(/^\/([a-z]{2})(\/|$)/);
  return m?.[1] ?? routing.defaultLocale;
}

export default auth(function middleware(req) {
  const { pathname } = req.nextUrl;
  const token = req.auth;

  if (isPublicPath(pathname)) {
    if (!pathname.startsWith("/api/")) {
      return intlMiddleware(req as unknown as NextRequest);
    }
    return NextResponse.next();
  }

  if (isApiPath(pathname)) {
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.next();
  }

  const locale = extractLocale(pathname);

  if (!token) {
    return NextResponse.redirect(getLocalizedSignInUrl(req as unknown as NextRequest, locale));
  }

  const role = (token.user as { role?: UserRole } | undefined)?.role;

  if (isAdminPath(pathname) && role !== "ADMIN") {
    return NextResponse.redirect(new URL(`/${locale}/auth/error?error=AccessDenied`, req.url));
  }

  if (isPortalPath(pathname) && role !== "OWNER" && role !== "TENANT" && role !== "ADMIN") {
    return NextResponse.redirect(new URL(`/${locale}/auth/error?error=AccessDenied`, req.url));
  }

  return intlMiddleware(req as unknown as NextRequest);
}) as (req: NextRequest) => Response | Promise<Response>;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)" ],
};
