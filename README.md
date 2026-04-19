# CondoGest (CondoClaude)

Condominium management software built entirely with Claude Code — an AI-driven multi-agent development experiment.

## About

CondoGest is a web-based platform for autonomous condominium administration under Portuguese horizontal property regime. It replaces dependency on external management companies by providing administrators and unit owners with a centralized portal for financial management, communication, and documentation.

**This project is being developed entirely by a team of AI agents orchestrated through Claude Code.** See [`agents/`](agents/) for the team structure and [`CLAUDE.md`](CLAUDE.md) for orchestration details.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 + shadcn/ui |
| Database | PostgreSQL (Supabase) |
| ORM | Prisma 7 |
| Authentication | Auth.js (NextAuth v5) — magic links |
| Email | Resend + React Email |
| Internationalization | next-intl (PT/EN) |
| Validation | Zod |
| Testing | Playwright (E2E) |
| Hosting | Vercel + Supabase |

## Implemented Features

- **Unit management** — create and manage condominium units, assign owners, track ownership history
- **Owner management** — invite owners via magic link, manage profiles and unit assignments
- **Fee management** — define ordinary and extraordinary quotas, generate per-unit charges
- **Budget management** — annual budgets with distribution by permilage or equal split, mid-year revision wizard
- **Payment registration** — register payments against charges, generate numbered PDF receipts, send receipt emails
- **Audit logging** — full audit trail for financial operations

## Planned / In Progress

- **Expense management** — record and categorize condominium expenses with attachments
- **Financial dashboard** — KPIs, balance sheets, reserve fund overview
- **Announcement board** — post and manage announcements to owners
- **Ticket system** — owners report issues; admins manage resolution
- **Owner portal** — personal financial view, receipt downloads, issue reporting

## Project Structure

```
/app                  # Pages and layouts (App Router)
  /[locale]           # i18n routes (pt/en)
    /(admin)          # Admin portal
    /(portal)         # Unit owner portal
  /api                # API routes (auth, receipts, cron, health)
/components           # Reusable React components
/lib                  # Utilities, configs, helpers
/services             # Business logic (financial, email, PDF, user)
/prisma               # Schema, migrations, seed data
/messages             # Translation files (pt.json, en.json)
/emails               # Email templates (React Email)
/types                # TypeScript types and interfaces
/e2e                  # Playwright end-to-end tests
/docs                 # Technical specification and design specs
/agents               # AI agent system prompts
```

## Documentation

- [Technical Specification](docs/specification.md) — full project spec including data model, API design, and roadmap
- [Agent Team](agents/) — multi-agent system prompts (PM, Designer, Mid Dev, Junior Dev)
- [CLAUDE.md](CLAUDE.md) — orchestration setup and operating modes

## Development

```bash
# Install dependencies
npm install

# Set up environment variables
cp .env.example .env.local
# Edit .env.local: uncomment local PostgreSQL URLs for development/testing,
# or configure Supabase credentials for production

# Run Prisma migrations
npx prisma migrate dev

# Start development server
npm run dev
```

**Database:** Development uses local PostgreSQL (Docker) by default. Production uses Supabase. Both connection strings are in `.env.local` — uncomment your choice.

### Running tests

```bash
# Run Playwright E2E tests (automatically seeds test data)
npm run test:e2e

# Interactive UI mode for debugging
npm run test:e2e:ui

# Headed mode (shows browser)
npm run test:e2e:headed

# Debug mode (step through with inspector)
npm run test:e2e:debug
```

## License

Private — internal use only.
