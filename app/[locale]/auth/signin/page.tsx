import { signIn } from "@/lib/auth";
import { getTranslations } from "next-intl/server";
import { Building2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";
import SignInForm from "@/components/auth/SignInForm";

interface SignInPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}

export default async function SignInPage({
  params,
  searchParams,
}: SignInPageProps) {
  const { locale } = await params;
  const searchParamsResolved = await searchParams;
  const callbackUrl =
    searchParamsResolved.callbackUrl ?? `/${locale}/auth/callback`;
  const error = searchParamsResolved.error;

  const t = await getTranslations("auth");

  const getErrorMessage = (errorCode: string): string => {
    switch (errorCode) {
      case "Verification":
        return t("authError.verificationFailed");
      case "AccessDenied":
        return t("authError.accessDenied");
      case "RateLimit":
        return t("authError.rateLimit");
      default:
        return t("authError.unknownError");
    }
  };

  const signInAction = async (formData: FormData) => {
    "use server";
    const email = formData.get("email") as string;
    await signIn("email", { email, redirectTo: callbackUrl });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-blue-50 px-4 py-12">
      <div className="w-full max-w-sm flex flex-col">
        {/* Card */}
        <Card className="border-slate-200 shadow-md">
          <CardHeader className="pb-4">
            <div className="flex justify-center mb-4">
              <div className="flex items-center gap-2">
                <Building2 className="w-8 h-8 text-primary" />
                <CardTitle className="text-2xl font-bold text-primary">
                  CondoGest
                </CardTitle>
              </div>
            </div>
            <div className="text-center space-y-1">
              <h2 className="text-lg font-semibold text-slate-800">
                {t("magicLink.title")}
              </h2>
              <p className="text-sm text-slate-500">
                {t("magicLink.description")}
              </p>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            <SignInForm
              action={signInAction}
              error={error ? getErrorMessage(error) : undefined}
              callbackUrl={callbackUrl}
            />
          </CardContent>
        </Card>

        {/* Language Switcher */}
        <div className="flex justify-center mt-6">
          <LanguageSwitcher />
        </div>
      </div>
    </div>
  );
}
