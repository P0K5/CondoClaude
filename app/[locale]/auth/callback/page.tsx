import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";

interface CallbackPageProps {
  params: Promise<{ locale: string }>;
}

/**
 * Post-sign-in redirect page. Auth.js redirects here after email verification
 * when no callbackUrl is set. We read the session role and redirect to the
 * appropriate dashboard.
 */
export default async function AuthCallbackPage({ params }: CallbackPageProps) {
  const { locale } = await params;
  const session = await getServerSession();

  if (!session) {
    redirect(`/${locale}/auth/signin`);
  }

  const role = session.user.role;

  if (role === "ADMIN") {
    redirect(`/${locale}/admin`);
  }

  if (role === "OWNER" || role === "TENANT") {
    redirect(`/${locale}/portal`);
  }

  // Fallback for VIEWER or unknown roles — send to sign-in
  redirect(`/${locale}/auth/signin`);
}
