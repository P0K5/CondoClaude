"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter, usePathname } from "next/navigation";
import { useTransition } from "react";

export default function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("settings.language");
  const [isPending, startTransition] = useTransition();

  function switchLocale(nextLocale: string) {
    // The pathname includes the current locale prefix (e.g. /pt/dashboard).
    // Replace it with the next locale to build the new path.
    const segments = pathname.split("/");
    segments[1] = nextLocale;
    const nextPath = segments.join("/");

    startTransition(() => {
      router.push(nextPath);
    });
  }

  return (
    <div className="flex items-center gap-2" aria-label={t("title")}>
      <button
        onClick={() => switchLocale("pt")}
        disabled={locale === "pt" || isPending}
        className={`px-2 py-1 text-sm rounded transition-colors ${
          locale === "pt"
            ? "font-semibold text-blue-600 cursor-default"
            : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
        }`}
        aria-pressed={locale === "pt"}
      >
        PT
      </button>
      <span className="text-zinc-300 dark:text-zinc-600" aria-hidden="true">|</span>
      <button
        onClick={() => switchLocale("en")}
        disabled={locale === "en" || isPending}
        className={`px-2 py-1 text-sm rounded transition-colors ${
          locale === "en"
            ? "font-semibold text-blue-600 cursor-default"
            : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
        }`}
        aria-pressed={locale === "en"}
      >
        EN
      </button>
    </div>
  );
}
