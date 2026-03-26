export default function VerifyPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950 px-4">
      <div className="w-full max-w-sm text-center">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 mb-8">CondoGest</h1>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm p-6">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50 mb-2">
            Verifique o seu e-mail / Check your email
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-2">
            PT: Enviámos um link de acesso para o seu endereço de e-mail.
          </p>
          <p className="text-xs text-zinc-400 dark:text-zinc-500 mb-4">
            EN: We sent a sign-in link to your email address.
          </p>
          <p className="text-xs text-zinc-400 dark:text-zinc-500">
            PT: O link expira em 24 horas. / EN: The link expires in 24 hours.
          </p>
        </div>
        <p className="mt-6 text-center text-xs text-zinc-400 dark:text-zinc-600">
          © {new Date().getFullYear()} CondoGest
        </p>
      </div>
    </div>
  );
}
