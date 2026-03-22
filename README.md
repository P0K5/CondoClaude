# CondoGest (CondoClaude)

Condominium management software built entirely with Claude Code — an AI-driven multi-agent development experiment.

## About

CondoGest is a web-based platform for autonomous condominium administration under Portuguese horizontal property regime. It replaces dependency on external management companies by providing administrators and unit owners with a centralized portal for financial management, communication, and documentation.

**This project is being developed entirely by a team of AI agents orchestrated through Claude Code.** See [`agents/`](agents/) for the team structure and [`CLAUDE.md`](CLAUDE.md) for orchestration details.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14+ (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS + shadcn/ui |
| Database | PostgreSQL (Supabase) |
| ORM | Prisma |
| Authentication | Auth.js (NextAuth v5) — magic links |
| Email | Resend + React Email |
| PDF Generation | @react-pdf/renderer |
| Internationalization | next-intl (PT/EN) |
| Validation | Zod |
| File Storage | Supabase Storage |
| Hosting | Vercel + Supabase |
| Monitoring | Vercel Analytics + Sentry |

## Key Features (V1)

- **Financial management** — fees (ordinary/extraordinary), payment registration, PDF receipts, expense tracking, reserve fund, balance sheets
- **Communication** — automated emails, announcement board, issue tracking (tickets)
- **Unit owner portal** — personal financial view, receipt downloads, issue reporting
- **Admin portal** — full condominium management dashboard with KPIs
- **Bilingual** — Portuguese and English
- **GDPR compliant** — data minimization, right to erasure, audit logging

## Project Structure

```
/app                  # Pages and layouts (App Router)
  /[locale]           # i18n routes (pt/en)
    /(admin)          # Admin portal
    /(portal)         # Unit owner portal
  /api                # API routes (webhooks, cron)
/components           # Reusable React components
/lib                  # Utilities, configs, helpers
/services             # Business logic (financial, email, PDF)
/prisma               # Schema, migrations, seed data
/messages             # Translation files (pt.json, en.json)
/emails               # Email templates (React Email)
/types                # TypeScript types and interfaces
/docs                 # Technical specification and design specs
/agents               # AI agent system prompts
```

## Documentation

- [Technical Specification](docs/specification.md) — full project spec including data model, API design, and roadmap
- [Agent Team](agents/) — multi-agent system prompts (PM, Designer, Senior Dev, Mid Dev, Junior Dev)
- [CLAUDE.md](CLAUDE.md) — orchestration setup and operating modes

## Development

```bash
# Install dependencies
npm install

# Set up environment variables
cp .env.example .env.local

# Run Prisma migrations
npx prisma migrate dev

# Start development server
npm run dev
```

## License

Private — internal use only.
