/**
 * Access-control decision for the email templates preview page (#65),
 * extracted into a plain function so it's unit-testable without rendering
 * the async server page component or mocking next-intl/next-auth's full
 * server machinery.
 */

export interface AccessCheckSession {
  user?: {
    condominiumId?: string | null;
    role?: string | null;
  } | null;
}

export type AccessDecision =
  | { action: "allow" }
  | { action: "redirect"; href: "/auth/signin" }
  | {
      action: "redirect";
      href: { pathname: "/auth/error"; query: { error: "AccessDenied" } };
    };

/**
 * Admin-only per issue #65 — this route has no `/admin/` URL segment
 * (`(admin)` in the file path is a Next.js route group, stripped from the
 * URL), so `src/proxy.ts`'s `isAdminPath()` middleware check never applies
 * to it; the page must gate itself. The `AccessDenied` redirect target
 * matches what the middleware uses for routes it does cover.
 */
export function resolveEmailTemplatesPageAccess(
  session: AccessCheckSession | null,
): AccessDecision {
  if (!session?.user?.condominiumId) {
    return { action: "redirect", href: "/auth/signin" };
  }

  if (session.user.role !== "ADMIN") {
    return {
      action: "redirect",
      href: { pathname: "/auth/error", query: { error: "AccessDenied" } },
    };
  }

  return { action: "allow" };
}
