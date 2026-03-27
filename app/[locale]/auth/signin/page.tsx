import { signIn } from "@/lib/auth";
import { getTranslations } from "next-intl/server";
import { Building2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";

interface SignInPageProps {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const callbackUrl = params.callbackUrl ?? "/auth/callback";
  const error = params.error;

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
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200">
                <p className="text-sm text-red-700 font-medium">
                  {getErrorMessage(error)}
                </p>
              </div>
            )}

            <form
              action={async (formData: FormData) => {
                "use server";
                const email = formData.get("email") as string;
                await signIn("email", { email, redirectTo: callbackUrl });
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  {t("magicLink.emailLabel")}
                </label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={t("magicLink.emailPlaceholder")}
                  className="border-slate-300"
                />
              </div>

              <Button
                type="submit"
                className="w-full h-10 bg-primary hover:bg-primary/90 text-white font-semibold"
              >
                {t("magicLink.submitButton")}
              </Button>
            </form>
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
