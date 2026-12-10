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
- Typecheck: `npx tsc --noEmit`
- Build (when touching config, Prisma schema or routing): `npm run build`
- E2E: `npm run test:e2e` — needs `.env.local` (database + auth) and seeded
  data (`npm run seed:e2e`). Run the specs for the area you changed; say in
  the PR if you could not run them.

## Test conventions

- E2E (Playwright): `e2e/tests/`, fixtures in `e2e/fixtures/`, global setup
  `e2e/global-setup.ts`.
- Service unit tests live in `services/__tests__/*.test.ts` and `lib/*.test.ts`.

## CI checks required for merge

- None yet — the repo has no GitHub Actions. The PM verifies lint, format
  check and typecheck locally (or from the dev's PR description) before approving.
- AI reviewer: none.

## Branch protection

- Not available (private repo on a free plan). "No direct pushes to `main`" is
  enforced only by the team rules — never push to `main`.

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

- **The unit tests can't run:** `services/__tests__` and `lib/storage.test.ts`
  are written for Jest (`jest.mock`), but Jest isn't installed or configured
  and `package.json` has no test script. Until that's fixed, don't count them
  as coverage; adding a working unit test runner is its own issue.
- Past PRs show the PM account (`P0K5`) as author — dev PRs must use the
  operational token chained with `gh pr create`.
