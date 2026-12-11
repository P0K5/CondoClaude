import { getTranslations, setRequestLocale } from "next-intl/server";
import { Building2, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "@/src/navigation";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";

interface AuthErrorPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function AuthErrorPage({
  params,
  searchParams,
}: AuthErrorPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const resolvedSearch = await searchParams;
  const error = resolvedSearch.error ?? "Default";

  const t = await getTranslations("auth");

  const getErrorTitle = (): string => {
    switch (error) {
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

  const errorTitle = getErrorTitle();

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-blue-50 px-4 py-12">
      <div className="w-full max-w-sm flex flex-col">
        {/* Card */}
        <Card className="border-slate-200 shadow-md border-red-200 bg-red-50/30">
          <CardHeader className="pb-4">
            <div className="flex justify-center mb-4">
              <div className="flex items-center gap-2">
                <Building2 className="w-8 h-8 text-primary" />
                <CardTitle className="text-2xl font-bold text-primary">
                  CondoGest
                </CardTitle>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="space-y-4 text-center py-4">
              <div className="flex justify-center mb-4">
                <AlertCircle className="w-12 h-12 text-red-600" />
              </div>

              <h3 className="text-xl font-semibold text-slate-900">
                {t("authError.title")}
              </h3>

              <p className="text-sm text-slate-600">{errorTitle}</p>
            </div>

            <div className="space-y-3">
              <Button
                asChild
                className="w-full h-10 bg-primary hover:bg-primary/90 text-white font-semibold"
              >
                <Link href="/auth/signin">{t("authError.backToSignIn")}</Link>
              </Button>
            </div>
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
