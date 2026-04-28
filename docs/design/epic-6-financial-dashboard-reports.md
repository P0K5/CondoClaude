# Design Spec — Financial Dashboard & Reports (Epic 6)

> **Epic:** #20 — Financial Dashboard & Reports
> **Status:** Approved — Ready for implementation
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Revised:** 2026-04-28 — Epic 4.1/4.2 alignment amendments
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

- **Route:** `/{locale}/admin` — replaces the placeholder at `app/[locale]/(admin)/admin/page.tsx`
- **Purpose:** Primary landing page after admin login. Overview of everything important.

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Dashboard                           [Fiscal Year: ▾] │
│ Good morning, Admin                  2026             │
│ Last updated: 14:32  [↺ Refresh]                      │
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
│    [Penalty only]           │    │  🛗 22%      │    │
│ 3. Unit B — Maria Costa     │    │  Other 12%   │    │
│    € 450,00 (1 charge)     │    └──────────────┘    │
│                             │                        │
│ [View all outstanding →]    │                        │
│                             │                        │
└─────────────────────────────┴────────────────────────┘

┌─ Reserve Fund ───────────────────────────────────────┐
│                                                       │
│  Balance: € 8.450,00   Min Required: € 3.600,00      │
│  ✅ Above minimum (10% of annual budget)              │
│  Monthly Contribution: € 300,00                       │
│                                                       │
│  [Sparkline: 12-month trend ───────────/]             │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Layout behavior:**
- **Desktop (≥1024px):** 4-col KPI row (`grid-cols-4`), 2-col grid for chart sections (`grid-cols-2`), full-width reserve fund
- **Tablet (768–1023px):** 2×2 KPI grid (`grid-cols-2`), stacked charts (`grid-cols-1`)
- **Mobile (<768px):** Single-column stack (`grid-cols-1`). Charts simplified (smaller, fewer data points)
- **Tailwind pattern:** `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4` for KPI row (matches established pattern in expenses-client.tsx)

**KPI Card component spec:**

```
┌──────────────────┐
│ 💰 Balance        │  ← Icon + label (muted)
│                   │
│ € 24.500,00      │  ← Value (heading-2, tabular-nums)
│ 14 charges       │  ← Subtitle (body-sm, muted) — optional
│                   │
│ ↑ 12% vs last mo │  ← Trend (green if positive, red if negative)
└──────────────────┘
```

**KPI card notes:**
- Outstanding and Overdue KPI values include **all** `Charge.kind` values (BUDGET + PENALTY + ADJUSTMENT) as provided by the aggregation service. No UI-layer filtering by kind.
- Penalty income is surfaced in the Balance Sheet report as a dedicated revenue line (see Reports Page below), not as a 5th KPI card. Rationale: the admin's Flow 1 goal is a < 30-second scan; a penalty KPI adds cognitive load without a corresponding admin action. Penalty volume is an accounting concern surfaced at report time.
- The `KPICard` component may need a `subtitle` prop to display the secondary metric (e.g., "14 charges"). Current component only accepts `value: string | number`. If the prop is not added, the developer may combine value and subtitle into the value string — Tech Lead PM to decide. [suggestion logged for follow-up]

**Data freshness:**
- Show "Last updated: [HH:MM]" below PageHeader with a manual refresh button (↺).
- Accept 5-minute data staleness — no polling. User clicks refresh for fresh data.
- [Tech constraint: no real-time polling for V1 — agreed approach: manual refresh + timestamp]

**Chart specifications:**
- **Revenue vs Expenses:** Grouped bar chart (side-by-side bars per month). Revenue = `--primary` color, Expenses = `--muted-foreground`. Y-axis: euro amounts. X-axis: months.
- **Expenses by Category:** Donut chart with category colors matching Epic 5 spec. Center: total amount. Legend below.
- **Reserve Fund:** Sparkline (small line chart) showing 12-month balance evolution.
- **Chart library:** Recharts — confirmed by Senior Dev. Install via `npm install recharts`.

**Top Debtors — charge kind badge:**
- If all outstanding charges for a unit are of kind `PENALTY` (no `BUDGET` or `ADJUSTMENT` arrears), display a `StatusBadge` variant `penalty` (small, red) with label "Penalty only" next to the amount.
- Example: `€ 900,00 (2 charges) [Penalty only]`
- Rationale: distinguishes enforcement recovery (penalty only) from quota non-payment (budget arrears), helping the admin decide the appropriate follow-up action.
- **Service requirement:** The dashboard aggregation service (#53) must include `allChargesArePenalty: boolean` per debtor entry in the Top Debtors output.

**Reserve Fund panel:**
- Reuse the `ReserveFundPanel` component from `components/financial/reserve-fund-panel.tsx` (Epic 4.2.11).
- Feed it with data from `getReserveFundStatus()` in the dashboard service (#53). Do **not** duplicate reserve fund math in the dashboard page.
- The `reserveFundPercentage` prop is read from the active `AnnualBudget` snapshot — it is **not** hardcoded to 10%. The percentage shown in the compliance badge ("Above minimum (X% of annual budget)") is dynamic.
- [Tech constraint: reserveFundPercentage is snapshotted per AnnualBudget — agreed approach: reuse ReserveFundPanel component with data from getReserveFundStatus()]

---

### Reports Page

- **Route:** `/{locale}/financial/reports` → `app/[locale]/(admin)/financial/reports/page.tsx`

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
│  Ordinary Fees Collected          € 27.000,00         │
│  Extraordinary Fees Collected     €  2.100,00         │
│  Reserve Fund Contributions       €  8.700,00         │
│  Penalty Income                   €    450,00         │
│  Adjustments                      +€   120,00         │
│                                   ──────────          │
│  Total Revenue                    € 38.370,00         │
│                                                       │
│  EXPENSES                                             │
│  Maintenance                      €  4.200,00         │
│  Cleaning                         €  1.800,00         │
│  Insurance                        €  1.200,00         │
│  Elevator                         €  2.100,00         │
│  Utilities                        €  1.350,00         │
│  Administration                   €    500,00         │
│  Other                            €    350,00         │
│                                   ──────────          │
│  Total Expenses                   € 11.500,00         │
│                                                       │
│  ─────────────────────────────────────────            │
│  NET BALANCE                      € 26.870,00         │
│  Reserve Fund Balance             €  8.450,00         │
│                                                       │
│                 [📄 Export PDF]  [📊 Export CSV]       │
└──────────────────────────────────────────────────────┘
```

**Balance Sheet revenue lines — charge kind mapping:**

| Line | Source | `Charge.kind` / Quota type |
|---|---|---|
| Ordinary Fees Collected | Payments on `kind=BUDGET` charges where parent `Quota.type=ORDINARY` | `BUDGET` + `ORDINARY` |
| Extraordinary Fees Collected | Payments on `kind=BUDGET` charges where parent `Quota.type=EXTRAORDINARY` | `BUDGET` + `EXTRAORDINARY` |
| Reserve Fund Contributions | Payments on charges where parent `Quota.type=RESERVE_FUND` | `RESERVE_FUND` quota payments |
| Penalty Income | Payments on `kind=PENALTY` charges | `PENALTY` |
| Adjustments | Sum of `kind=ADJUSTMENT` charges collected (positive or negative) | `ADJUSTMENT` |

**Adjustments display rule:** Adjustments can be positive (debit adjustments from budget increase) or negative (credit-based from budget reduction). Show the sign explicitly: `+€ 120,00` or `−€ 45,00`. Do NOT show as absolute value. In PDF export, use the same signed format.

**`Charge.quotaId` nullability:** `PENALTY` and `ADJUSTMENT` charges have a nullable `quotaId`. All aggregations that join through `charge.quota` must handle null safely.

**Reserve Fund Balance line** at the bottom is informational (balance at end of period), not a revenue item. Call `getReserveFundStatus()` from #53 — do not duplicate the math.

**Payment List columns:** Include a **Charge Kind** column (BUDGET / PENALTY / ADJUSTMENT) so accountants can audit per kind. A single payment can be allocated to multiple charges of different kinds via FIFO.

**PDF report template:** Clean, professional layout, A4 landscape. Condominium header (name, fiscal ID, address), report title, period, itemized revenue/expenses with charge-kind breakdown, totals, reserve fund status. Use `@react-pdf/renderer` (same as `components/pdf/receipt-template.tsx` from Epic 4).

**V1 scope:** Predefined report types only — Balance Sheet, Payment List, Expense List. No custom report builder.

---

## Design tokens / references

- KPI cards: Use `KPICard` composite component from Epic 1 (`components/common/KPICard.tsx`)
- Chart colors: Revenue = `--primary`, Expenses = `--muted-foreground`, category colors from Epic 5
- Trend indicators: `↑` green (`--status-success`), `↓` red (`--status-danger`), `→` gray (no change)
- Report preview: monospaced amounts for alignment (`font-variant-numeric: tabular-nums`), clear section dividers
- "Penalty only" badge: `StatusBadge` variant `penalty` (red, small) — existing component
- Reserve Fund panel: `ReserveFundPanel` from `components/financial/reserve-fund-panel.tsx`

---

## Accessibility notes

- **Chart text alternatives:** Each chart is wrapped in a `<figure>` element. Immediately following the chart, a `<details open>` element provides the data as an accessible `<table>`. The `open` attribute is required — it ensures screen readers can access the table content without requiring the user to activate a disclosure widget. Sighted users see a `<summary>` label (e.g., "Data table: Revenue vs Expenses") and can collapse the table. The `<summary>` carries an `aria-label` matching the chart title.
- KPI values use `aria-label` with full description: `"Current balance: 24,500 euros, up 12% from last month"`
- Trend arrows use `aria-hidden="true"` — direction is communicated via adjacent text ("up", "down")
- PDF/CSV export buttons clearly labeled with file type in the button text
- Date range inputs use accessible date pickers (keyboard navigable, `aria-label` on each input)
- "Penalty only" badge uses text content (not color alone) to communicate meaning — `StatusBadge` already includes text label
- Reserve Fund compliance badge uses `role="status"` and `aria-label` — already implemented in `ReserveFundPanel`
- Adjustments with negative sign: use a proper minus sign (`−`, U+2212) rather than a hyphen (`-`) for screen reader pronunciation accuracy

---

## Open questions

> All original open questions (data freshness, chart library, custom reports) resolved by Senior Dev review and Epic 4.1/4.2 alignment. See issue #20 comments for resolution details.

1. **KPICard `subtitle` prop:** The dashboard requires a secondary metric below the main value (e.g., "14 charges" under Outstanding). The current `KPICard` component only exposes `value: string | number`. Recommend adding an optional `subtitle` prop. Non-blocking — developer may combine into value string as interim. Tech Lead PM to log as follow-up issue. [suggestion]

2. **Adjustments accounting treatment:** When Adjustments are negative (credit-based), the line shows `−€ 45,00` in the revenue section, reducing Total Revenue. Confirm with Tech Lead PM that this is the intended accounting treatment (vs. a contra-revenue presentation). [question for Tech Lead PM — non-blocking for implementation]
