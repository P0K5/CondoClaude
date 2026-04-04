import { redirect } from "next/navigation";
import { cookies } from "next/headers";

export default async function AuthErrorRootPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const cookieStore = await cookies();
  const localeCookie = cookieStore.get("NEXT_LOCALE")?.value;
  const locale = localeCookie === "en" ? "en" : "pt";
  const { error } = await searchParams;
  const query = error ? `?error=${error}` : "";
  redirect(`/${locale}/auth/error${query}`);
}
