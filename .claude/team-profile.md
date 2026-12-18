# Team profile — CondoGest (CondoClaude)

<!--
Project-specific settings for the agent-team plugin, imported from CLAUDE.md.
The plugin's skills read values "from the team profile" — keep the headings
stable. Process rules live in the plugin; only CondoGest facts go here.
-->

## Project

CondoGest is a web platform for self-managed condominium administration under
the Portuguese horizontal property regime: fees, payments and receipts,
expenses, budgets, financial dashboards/reports, email, announcements, and an
owner portal. Next.js 16 (App Router) + TypeScript, Tailwind v4 + shadcn/ui
(Radix), PostgreSQL on Supabase via Prisma 7, Auth.js (NextAuth v5, magic
links), Resend + React Email, next-intl (`messages/pt.json`, `messages/en.json`),
deployed on Vercel. Product spec: `docs/specification.md`.

## Repository

- GitHub: `P0K5/CondoClaude` (private) — default branch `main`
- PM account (GITHUB_TOKEN_SUPERVISOR): `P0K5`
- Operational account (GITHUB_TOKEN_OPERATIONAL): `ClaudioSenior` — dev PRs must show this author
- Project board: GitHub Projects v2 **#3 "CondoClaude"** (owner `P0K5`).
  Board #2 "CondoClaude Kanban" is an old, unused board — ignore it.
  Status options: Backlog → Ready → In Progress → In Review → Done
  (IDs in `.claude/session-context.env`, local only — refresh with the
  board-status bootstrap script).

## Commands — run exactly these before every push

- Lint: `npm run lint`
- Format check: `npm run format:check` (fix with `npm run format`)
- Unit tests: `npm test` (= `npm run test:unit` + `npm run test:jest`)
- Typecheck: `npx tsc --noEmit` — must report 0 errors (CI baseline is 0
  since #253; any new type error fails CI)
- Build (when touching config, Prisma schema or routing): `npm run build`
- E2E: `npm run test:e2e` — needs `.env.local` (database + auth) and seeded
  data (`npm run seed:e2e`). Run the specs for the area you changed; say in
  the PR if you could not run them.

## Test conventions

- **Service / pure-TS tests** (`*.test.ts` outside `lib/`, e.g. `services/__tests__/`):
  standalone `tsx` scripts with a hand-rolled Prisma mock and their own tiny
  test runner; each must exit non-zero on failure. Run all with
  `npm run test:unit`, one with `npx tsx <file>`.
- **React component tests** (`*.test.tsx`) and `lib/**/*.test.ts`: Jest + React
  Testing Library (`jest.config.mjs`, `jest.setup.ts`). Run with
  `npm run test:jest`, one with `npx jest --runInBand --runTestsByPath <file>`.
  The setup stubs `@/lib/auth`, `@/lib/auth/session` and `@react-pdf/renderer`.
- E2E (Playwright): `e2e/tests/`, fixtures in `e2e/fixtures/`, global setup
  `e2e/global-setup.ts`.

## CI checks required for merge

All must be green on the PR's **head SHA** before the PM approves:

- `CI` (`.github/workflows/ci.yml`):
  - `Unit tests`: `npm test`
  - `Typecheck (no new errors)`: `tsc` error count must not exceed
    `.github/tsc-error-baseline` (0 since #253)
  - `Lint + format (changed files)`: ESLint and Prettier on the files the PR
    changes. ESLint bans `next/link` and `redirect`/`useRouter` from
    `next/navigation` in `app/[locale]` and `components` (use `@/src/navigation`)
  - `i18n parity`: `npm run check:i18n`; `messages/pt.json` and `en.json` must
    have the same keys and ICU placeholders
  - `Build`: `next build` with dummy env
  - `Smoke (next start)` (since #308): builds, runs `next start` with the
    same dummy env as `Build`, and requires `/api/health` and
    `/pt/auth/signin` to return 200 and an unauthenticated `/pt/admin` to
    redirect to sign-in without a 500 — catches bugs (e.g. Edge-runtime
    middleware/proxy importing Node-only code) that only surface once a
    request is actually served, which `Build` alone can't
  - `Prisma schema drift`: a schema change without a migration fails
- `Secret Scanning` (`gitleaks`): PR and push commits; a full-history scan runs
  weekly and on demand (Actions → Secret Scanning → Run workflow). A finding
  is an incident: rotate the key, never allowlist a real secret.
- `PR body (Closes # + How to test)`: every closing keyword's issue number
  must appear in the branch, title or a commit, and `## How to test` must be
  filled in.
- `E2E (Playwright) — shard N/4` (`e2e.yml`): **required** since #315. The
  full suite (316 tests) is green, so any failing spec blocks approval: fix
  it or file a bug, never skip or loosen it.

**Path-gated jobs (since #322):** `Build`, `Smoke (next start)`, `Prisma
schema drift` (`ci.yml`) and every `E2E (Playwright) — shard N/4` shard
(`e2e.yml`) skip their real work — fast no-op success instead — when a PR's
changed files are _all_ one of this repo's known doc locations (`docs/**`,
`README.md`, `CLAUDE.md`, `.claude/team-profile.md`,
`.github/ai-review/reviewer-prompt.md`; a `changes` job in each workflow
computes this via `git diff` against the base branch, exposed as a
`docs_only` output). This is an allowlist of doc locations, not a denylist of
code/config areas: a denylist would have to name every top-level app/infra
path and root config file in the repo and silently reopens the gap for
anything it misses, while an allowlist only has to name where docs live and
defaults to "run the real jobs" for everything else — add a line here (and
in both workflow files) only if a genuinely new doc location is introduced.
`Unit tests`, `Typecheck`, `Lint + format`,
`i18n parity`, `PR body check` and `gitleaks` always run in full regardless
of path — they're cheap and a docs-only PR can still typo a message key or
leak a secret. Deliberately **not** a trigger-level `paths-ignore`: that makes
GitHub skip the whole workflow run for a matching PR, so a required check
would never get a reported status at all for that commit — fine today, but a
permanent "pending" once/if branch protection is enabled. Also deliberately
**not** a job-level `if:` on the gated jobs themselves: a job whose own `if:`
is false is reported as `skipped`, and that status cascades to any job that
`needs:` it. Instead, the `changes` job always runs and the gated jobs always
run too (`needs: changes`); only their expensive _steps_ carry a
`needs.changes.outputs.docs_only` step-level `if:`, so the job itself always
reports a real `success`.

Branch protection is not configured yet (pending the owner's decision), so
GitHub won't block a red merge. The PM enforces all of the above before
approving.

- **AI reviewer: `AI / DeepSeek review`**, prompt
  `.github/ai-review/reviewer-prompt.md` (CI-owned; agents don't edit it). It
  runs from the **base** commit, never the PR's code, because it holds
  `DEEPSEEK_API_KEY`. It is a first-pass reviewer: the PM reads its verdict
  and resolves every `[blocker]` before approving, but it does not replace
  the PM review. Until the secret exists it posts a neutral "skipped" check.
- **Designer approval is a PR comment**, not a GitHub review: the Designer
  uses the operational account, which authors the PRs, and GitHub won't let
  an account approve its own PR. The comment must state the verdict
  (APPROVE / REQUEST CHANGES) and the head SHA it applies to. A push after
  that SHA needs a fresh comment. Frontend PRs need it **before** merge.

## Branch protection

- The repo is **public** since 2026-12-17 (Actions minutes are free). Branch
  protection is available but not configured yet, so "No direct pushes to
  `main`" is enforced only by the team rules: never push to `main`.
- Public means issues, PRs and comments are visible to anyone. Never put
  secrets, customer data or private notes in them.

## PR body — mandatory sections

- Everything in `.github/pull_request_template.md`: `Closes #N`, what
  changed, why, how to test (including which commands/E2E specs were run).
- **Database migrations:** if the PR adds a Prisma migration, say so and
  describe how it applies.

## Docs that must stay current

- `docs/specification.md` — when behaviour diverges from the spec
- `docs/design/epic-*.md` — when implementation forces a design change
- `messages/pt.json` **and** `messages/en.json` — every user-facing string in both

## High-risk areas (PM does a manual deep-dive review)

- `prisma/schema.prisma` and `prisma/migrations/`
- Authentication and authorization (`lib/auth*`, middleware, role checks)
- Money: fees, payments, receipts, credits, budgets (`services/*`)
- Email sending (`services/email*`, `emails/`)
- File storage (`lib/storage.ts`, Supabase)

## Design

- Design specs: `docs/design/` (one per epic, `epic-<n>-<name>.md`)
- Design system / tokens: shadcn/ui components on Tailwind v4 — see
  `docs/design/epic-1-design-system-and-base-layouts.md`
- UI is bilingual (Portuguese primary, English); Portuguese copy is reviewed first.

## Codebase navigation

- graphify: no

## Project-only skills

- none yet

## Known pitfalls

- Typecheck and lint are clean (0 errors since #253), but many files predate
  `.prettierrc.json`, so `npm run format:check` over the whole repo is noisy.
  CI checks Prettier on **whole changed files**: before pushing, run
  `git diff --name-only origin/main | xargs npx prettier --check` and
  `--write` only the files you changed.
- Next.js `redirect()` works by throwing. Never call it inside a `try/catch`
  that turns errors into `{ success: false }` (it swallowed a successful
  delete in #288). Return a result and navigate on the client, or redirect
  after the `try`.
- In server pages, `redirect` from `@/src/navigation` takes `{ href, locale }`
  and must be `return redirect(...)`: TypeScript doesn't narrow on the
  destructured wrapper's `never` return without the `return`.
- Tests must exercise the real code. Don't copy route logic into a test, and
  don't name render-only tests after behaviour (#282, #283).
- GitHub's `ubuntu-latest` is now 26.04, which Playwright doesn't support yet.
  `e2e.yml` pins `ubuntu-24.04`.
- On Windows, Jest's `testMatch` finds no tests when run from inside
  `.claude/worktrees/`. Run a suite with
  `npx jest --runInBand --testMatch "**/<file>.test.tsx"` and say so in the PR.
- Every package the code imports must be in `package.json` — `zod` and
  `@react-pdf/renderer` were once used without being declared.
- Past PRs show the PM account (`P0K5`) as author — dev PRs must use the
  operational token chained with `gh pr create`.
- `sed -i` with a line range for a multi-line deletion is unreliable here:
  removing the E2E-test email guard in `lib/auth/email.ts` (#302) took six
  retries because each deletion shifted the line numbers the next command
  assumed. Use the Edit tool for multi-line removals — it matches on text,
  not line numbers.
