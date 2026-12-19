import { getTranslations } from "next-intl/server";

/**
 * Thin, mutable wrapper around next-intl/server's getTranslations.
 *
 * Real ES module named exports are frozen getters — a standalone test
 * script (services/__tests__/*.test.ts, run via `tsx`, not inside a React
 * Server Components bundler) can't reassign `next-intl/server`'s own
 * `getTranslations` export, and that export throws outside an RSC context
 * anyway. Routing every call through this plain, mutable object lets tests
 * monkeypatch `translate.getTranslations` the same way they monkeypatch
 * `lib/resend.ts`'s `resend` client, so they exercise the real calling code
 * instead of being blocked by an unrelated environment gap.
 */
export const translate = {
  getTranslations,
};
