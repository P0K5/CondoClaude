import { redirect } from "next/navigation";
import { cookies } from "next/headers";

/**
 * NextAuth redirects here after email submission (/auth/verify?provider=email&type=email).
 * This page has no locale prefix, so we redirect to the localized version.
 */
export default async function AuthVerifyRootPage() {
  const cookieStore = await cookies();
  const localeCookie = cookieStore.get("NEXT_LOCALE")?.value;
  const locale = localeCookie === "en" ? "en" : "pt";
  redirect(`/${locale}/auth/verify`);
}
