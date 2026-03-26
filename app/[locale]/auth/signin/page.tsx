import { signIn } from "@/lib/auth";

interface SignInPageProps {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  // When no callbackUrl is provided, redirect to /auth/callback which
  // performs role-based routing (ADMIN → /admin, OWNER/TENANT → /portal).
  const callbackUrl = params.callbackUrl ?? "/auth/callback";
  const error = params.error;

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">CondoGest</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Gestão de Condomínios / Condominium Management
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm p-6">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50 mb-1">
            Iniciar sessão / Sign in
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-6">
            PT: Introduza o seu e-mail para receber um link de acesso.
            <br />
            <span className="text-xs">EN: Enter your email to receive a sign-in link.</span>
          </p>
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800">
              <p className="text-sm text-red-700 dark:text-red-300">{getErrorMessage(error)}</p>
            </div>
          )}
          <form
            action={async (formData: FormData) => {
              "use server";
              const email = formData.get("email") as string;
              await signIn("email", { email, redirectTo: callbackUrl });
            }}
          >
            <div className="mb-4">
              <label
                htmlFor="email"
                className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                E-mail
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="nome@exemplo.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-50 text-white dark:text-zinc-900 text-sm font-semibold hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors"
            >
              Enviar link / Send link
            </button>
          </form>
        </div>
        <p className="mt-6 text-center text-xs text-zinc-400 dark:text-zinc-600">
          © {new Date().getFullYear()} CondoGest
        </p>
      </div>
    </div>
  );
}

function getErrorMessage(error: string): string {
  switch (error) {
    case "Verification": return "PT: O link expirou ou já foi utilizado. / EN: The link has expired or was already used.";
    case "AccessDenied": return "PT: Acesso negado. / EN: Access denied.";
    default: return "PT: Ocorreu um erro. Tente novamente. / EN: An error occurred. Please try again.";
  }
}
