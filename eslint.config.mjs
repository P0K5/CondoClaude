import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  // Locale-aware navigation (docs/design/epic-1-design-system-and-base-layouts.md §7.1):
  // internal links/redirects inside the locale tree must go through
  // `@/src/navigation` (next-intl's createNavigation) so the active locale is
  // prefixed automatically. A plain `next/link`/`next/navigation` call with a
  // hand-built `/${locale}/...` href is the recurring way this drops the locale.
  {
    files: ["app/\\[locale\\]/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next/link",
              message:
                "Use `Link` from `@/src/navigation` instead of `next/link` so the active locale is prefixed automatically (see docs/design/epic-1-design-system-and-base-layouts.md §7.1).",
            },
            {
              name: "next/navigation",
              importNames: ["redirect", "permanentRedirect", "useRouter"],
              message:
                "Use this from `@/src/navigation` instead of `next/navigation` so the active locale is prefixed automatically (see docs/design/epic-1-design-system-and-base-layouts.md §7.1).",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent worktree artifacts
    ".claude/**",
  ]),
]);

export default eslintConfig;
