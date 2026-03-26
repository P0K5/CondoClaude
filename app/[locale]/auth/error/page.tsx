interface AuthErrorPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function AuthErrorPage({ searchParams }: AuthErrorPageProps) {
  const params = await searchParams;
  const error = params.error ?? "Default";
  const { titlePt, titleEn, descPt, descEn } = getErrorContent(error);

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">CondoGest</h1>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm p-6">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50 text-center mb-2">
            {titlePt} / {titleEn}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center mb-1">{descPt}</p>
          <p className="text-xs text-zinc-400 dark:text-zinc-500 text-center mb-6">{descEn}</p>
          <a
            href="/auth/signin"
            className="block w-full py-2 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-50 text-white dark:text-zinc-900 text-sm font-semibold text-center hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors"
          >
            Voltar ao início de sessão / Back to sign in
          </a>
        </div>
        <p className="mt-6 text-center text-xs text-zinc-400 dark:text-zinc-600">
          © {new Date().getFullYear()} CondoGest
        </p>
      </div>
    </div>
  );
}

interface ErrorContent { titlePt: string; titleEn: string; descPt: string; descEn: string; }

function getErrorContent(error: string): ErrorContent {
  switch (error) {
    case "Verification": return {
      titlePt: "Link inválido ou expirado", titleEn: "Invalid or expired link",
      descPt: "O link de acesso expirou ou já foi utilizado.", descEn: "The sign-in link has expired or was already used.",
    };
    case "AccessDenied": return {
      titlePt: "Acesso negado", titleEn: "Access denied",
      descPt: "Não tem permissão para aceder a esta área.", descEn: "You do not have permission to access this area.",
    };
    case "RateLimit": return {
      titlePt: "Demasiados pedidos", titleEn: "Too many requests",
      descPt: "Aguarde 15 minutos.", descEn: "Wait 15 minutes.",
    };
    default: return {
      titlePt: "Erro de autenticação", titleEn: "Authentication error",
      descPt: "Tente novamente.", descEn: "Please try again.",
    };
  }
}
