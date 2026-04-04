import { redirect } from "next/navigation";
import { cookies } from "next/headers";

export default async function AuthSignInRootPage() {
  const cookieStore = await cookies();
  const localeCookie = cookieStore.get("NEXT_LOCALE")?.value;
  const locale = localeCookie === "en" ? "en" : "pt";
  redirect(`/${locale}/auth/signin`);
}
