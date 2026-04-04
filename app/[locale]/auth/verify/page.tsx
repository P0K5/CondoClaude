import { getTranslations, setRequestLocale } from "next-intl/server";
import { Building2, Mail } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";

interface VerifyPageProps {
  params: Promise<{ locale: string }>;
}

export default async function VerifyPage({ params }: VerifyPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");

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
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="space-y-4 text-center py-6">
              <div className="flex justify-center mb-4">
                <Mail className="w-12 h-12 text-primary/70" />
              </div>

              <h3 className="text-xl font-semibold text-slate-900">
                {t("verify.title")}
              </h3>

              <div className="space-y-2">
                <p className="text-sm text-slate-600">
                  {t("verify.description")}
                </p>
                <p className="text-xs text-slate-500">
                  {t("verify.expiresIn")}
                </p>
              </div>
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
