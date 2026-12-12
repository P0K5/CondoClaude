import { redirect } from "@/src/navigation";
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
    return redirect({ href: "/auth/signin", locale });
  }

  const role = session.user.role;

  if (role === "ADMIN") {
    return redirect({ href: "/admin", locale });
  }

  if (role === "OWNER" || role === "TENANT") {
    return redirect({ href: "/portal", locale });
  }

  // Fallback for VIEWER or unknown roles — send to sign-in
  return redirect({ href: "/auth/signin", locale });
}
