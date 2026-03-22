# Design Spec — Financial Dashboard & Reports (Epic 6)

> **Epic:** #20 — Financial Dashboard & Reports
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 3 Fees, Epic 4 Payments, Epic 5 Expenses

---

## User goal

The administrator needs a single-screen overview of the condominium's financial health: how much money is coming in, going out, what's overdue, and whether the reserve fund is adequate. They also need to generate reports for meetings and accountants.

---

## User flows

### Flow 1: Daily financial check
1. Admin logs in → lands on **Dashboard**
2. Scans KPI cards for key metrics (balance, outstanding, overdue)
3. Glances at collection chart to spot trends
4. Checks "Top Debtors" to identify problem units
5. Done in < 30 seconds

### Flow 2: Generate annual report for meeting
1. Admin navigates to **Financial > Reports**
2. Selects fiscal year and report type (Balance Sheet)
3. Previews the report on screen
4. Exports as PDF or CSV
5. Shares at the annual general meeting

---

## Screen layouts

### Admin Dashboard

- **Route:** `/admin/dashboard`
- **Purpose:** Primary landing page after admin login. Overview of everything important.

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Dashboard                           [Fiscal Year: ▾] │
│ Good morning, Admin                  2026             │
└──────────────────────────────────────────────────────┘

┌─ KPI Cards (4 columns) ─────────────────────────────┐
│ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐│
│ │ 💰 Bal.  │ │ ⏳ Outst. │ │ 🔴 Overdue│ │ 🎫 Issues││
│ │          │ │          │ │          │ │          ││
│ │€24.500   │ │ €3.200   │ │ €1.800   │ │    4     ││
│ │          │ │ 14 chrgs │ │ 6 charges│ │ 2 urgent ││
│ │ ↑ 12%    │ │ ↓ 8%     │ │ ↑ 2      │ │          ││
│ └──────────┘ └──────────┘ └──────────┘ └──────────┘│
└──────────────────────────────────────────────────────┘

┌─────────────────────────────┬────────────────────────┐
│ Revenue vs Expenses (chart) │ Collection Status      │
│                             │                        │
│  €                          │  Mar 2026              │
│  4k ┤    ██                 │  ████████████░░░░  72% │
│  3k ┤ ██ ██ ██              │  Paid: €9.200         │
│  2k ┤ ██ ██ ██ ▓▓           │  Pending: €2.100      │
│  1k ┤ ██ ██ ██ ▓▓           │  Overdue: €1.500      │
│     └──────────────         │                        │
│      Jan Feb Mar Apr        │  [View all charges →]  │
│                             │                        │
│  ██ Revenue  ▓▓ Expenses    │                        │
│                             │                        │
└─────────────────────────────┴────────────────────────┘

┌─────────────────────────────┬────────────────────────┐
│ Top Debtors                 │ Expenses by Category   │
│                             │                        │
│ 1. Unit C — Pedro Ltd       │    ┌──────────────┐    │
│    € 1.200,00 (3 charges)  │    │   🔧 39%     │    │
│ 2. Unit F — Rita Sousa      │    │  🧹 15%      │    │
│    € 900,00 (2 charges)    │    │  ⚡ 12%       │    │
│ 3. Unit B — Maria Costa     │    │  🛗 22%      │    │
│    € 450,00 (1 charge)     │    │  Other 12%   │    │
│                             │    └──────────────┘    │
│ [View all outstanding →]    │                        │
│                             │                        │
└─────────────────────────────┴────────────────────────┘

┌─ Reserve Fund ───────────────────────────────────────┐
│                                                       │
│  Balance: € 8.450,00   Min Required: € 3.600,00      │
│  ✅ Above 10% minimum     Monthly: € 300,00           │
│                                                       │
│  [Sparkline: 12-month trend ───────────/]             │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Layout behavior:**
- **Desktop (≥1024px):** 4-col KPI row, 2-col grid for charts, full-width reserve fund
- **Tablet (768-1023px):** 2x2 KPI grid, stacked charts
- **Mobile (<768px):** Single-column stack. Charts simplified (smaller, fewer data points)

**KPI Card component spec:**

```
┌──────────────────┐
│ 💰 Balance        │  ← Icon + label (muted)
│                   │
│ € 24.500,00      │  ← Value (heading-2, tabular-nums)
│                   │
│ ↑ 12% vs last mo │  ← Trend (green if positive, red if negative)
└──────────────────┘
```

**Chart specifications:**
- **Revenue vs Expenses:** Grouped bar chart (side-by-side bars per month). Revenue = primary color, Expenses = muted color. Y-axis: euro amounts. X-axis: months.
- **Expenses by Category:** Donut chart with category colors matching Epic 5 spec. Center: total amount. Legend below.
- **Reserve Fund:** Sparkline (small line chart) showing 12-month balance evolution.
- **Chart library recommendation:** Recharts (React-native, responsive, accessible).

### Reports Page

- **Route:** `/admin/financial/reports`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Financial Reports                                     │
│ Generate and export financial summaries               │
└──────────────────────────────────────────────────────┘

┌─ Report Selector ────────────────────────────────────┐
│                                                       │
│  Report Type   [Balance Sheet         ▾]              │
│                                                       │
│  Period        [📅 Jan 2026] to [📅 Dec 2026]         │
│                Quick: [This Month] [This Quarter]     │
│                       [This Year] [Last Year]         │
│                                                       │
│  [Generate Report]                                    │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Report Preview ─────────────────────────────────────┐
│                                                       │
│  Balance Sheet — January to March 2026                │
│                                                       │
│  REVENUE                                              │
│  Ordinary Fees Collected        € 27.000,00           │
│  Extraordinary Fees Collected   €  2.100,00           │
│                                 ──────────            │
│  Total Revenue                  € 29.100,00           │
│                                                       │
│  EXPENSES                                             │
│  Maintenance                    €  4.200,00           │
│  Cleaning                       €  1.800,00           │
│  Insurance                      €  1.200,00           │
│  Elevator                       €  2.100,00           │
│  Utilities                      €  1.350,00           │
│  Administration                 €    500,00           │
│  Other                          €    350,00           │
│                                 ──────────            │
│  Total Expenses                 € 11.500,00           │
│                                                       │
│  ─────────────────────────────────────────            │
│  NET BALANCE                    € 17.600,00           │
│  Reserve Fund Balance           €  8.450,00           │
│                                                       │
│                 [📄 Export PDF]  [📊 Export CSV]       │
└──────────────────────────────────────────────────────┘
```

**PDF report template:** Clean, professional layout similar to receipt but landscape-oriented. Includes condominium header, period, itemized revenue/expenses, totals, and reserve fund status. Suitable for printing and sharing at general meetings.

---

## Design tokens / references

- KPI cards: Use `KPICard` composite component from Epic 1
- Chart colors: Revenue = `--primary`, Expenses = `--muted-foreground`, category colors from Epic 5
- Trend indicators: `↑` green (`--status-success`), `↓` red (`--status-danger`), `→` gray (no change)
- Report preview: monospaced amounts for alignment, clear section dividers

---

## Accessibility notes

- Charts must have text alternatives: summary table below each chart (collapsible, always available to screen readers)
- KPI values use `aria-label` with full description: "Current balance: 24,500 euros, up 12% from last month"
- Trend arrows are decorative — the direction is also communicated via text ("up", "down")
- PDF/CSV export buttons clearly labeled with file type
- Date range inputs use accessible date pickers

---

## Open questions

1. **Dashboard data freshness:** Real-time or cached with refresh interval? → *[Tech question for Senior Dev]* *UX recommendation: Show "Last updated: [time]" + manual refresh button. Accept 5-minute staleness for dashboard.*
2. **Chart library:** Recharts vs Chart.js vs Nivo? → *Recommendation: Recharts — best React integration, responsive, accessible via aria patterns. [Senior Dev to confirm]*
3. **Custom reports:** Should admins be able to build custom report queries? → *Recommendation: No for V1. The predefined report types (balance sheet, payment list, expense list) cover the general meeting requirements. Custom reports add significant complexity.*
