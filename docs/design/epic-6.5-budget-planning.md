# Design Spec — Budget Planning & Financial Tracking (Epic 6.5)

> **Epic:** #229 — Budget Planning & Financial Tracking
> **Status:** Approved — Ready for implementation
> **Designer:** Design-Agent
> **Date:** 2026-05-02
> **Depends on:** Epic 1 Design System, Epic 5 Expenses, Epic 6 Financial Dashboard & Reports
>
> **2026-12-16 — Budget wizard section updated to match the shipped layout**
> (product owner decision, issue #311): the wizard does not split "Budget
> Details" and "Planned Expenses" into two steps. Step 1 ("Orçamento")
> renders both the budget-detail fields and the planned-expenses editor on
> one screen; distribution method + collection settings moved into their own
> Step 2 ("Distribuição"), which this doc previously folded into Step 1. The
> shipped layout is canonical — no app change. See Flow 1 and Screen 1 below.
>
> **Known discrepancy, flagged for Designer/PM confirmation:** issue #311's
> own decision text describes this as a "3-step" layout, but the shipped
> create-mode wizard renders 4 distinct step-indicator entries/screens
> (`CREATE_STEPS` in `budget-wizard-client.tsx`); edit mode is the 3-step
> one (no standalone preview screen). This doc and the E2E specs
> (`07-budgets.spec.ts`) document the real 4-screen create-mode behaviour.
> The Designer approval comment on this PR should resolve which count is
> intended going forward.

---

## User goal

The administrator needs to plan the annual budget with named expense categories, monitor execution in real time (planned vs. actual per category), understand income collection performance against invoiced amounts, and generate a budget execution report for the annual general meeting.

The core problem this solves: today's AnnualBudget is a quota generator with no connection to actual spending. After Epic 6.5, the budget becomes a living financial plan the admin monitors month-by-month.

---

## User flows

### Flow 1: Create a new budget with planned expense categories

As shipped, this is a 4-step wizard: **Orçamento** (budget details + planned
expenses, same screen) → **Distribuição** (method + collection settings) →
**Pré-visualização** (per-unit distribution preview) → **Revisão** (summary +
save as draft).

1. Admin navigates to Financial > Budgets > New Budget
2. Completes **Step 1 ("Orçamento")** — fiscal year and annual amount, with
   the planned-expenses editor rendered inline below the same screen
   - Reviews the empty categories table with the auto-created "Others" system row
   - Adds named categories with group and planned amount
   - (Optional) copies categories from the previous fiscal year's budget
   - Sees a running total banner comparing total planned vs. annual budget amount
3. Completes **Step 2 ("Distribuição")** — distribution method, installments,
   due day, reserve fund %, late-penalty toggle, notes
4. Completes **Step 3 ("Pré-visualização")** — per-unit distribution preview
5. Completes **Step 4 ("Revisão")** — summary (including the distribution
   table again) + "Guardar como Rascunho"

Editing an existing draft skips the standalone preview screen: it is 3 steps
(Orçamento → Distribuição → Revisão), with the distribution recalculated
directly into the Review step.

### Flow 2: Record an expense and link it to a budget category

1. Admin navigates to Financial > Expenses > Add Expense
2. Fills in Category (existing expense type), Description, Amount, Date
3. **Selects a Budget Category (optional, new field)** — shown when an active budget exists for the expense's fiscal year
4. Saves expense — if no budget category selected, auto-assigned to "Others"

### Flow 3: Monitor budget execution on the budget detail page

1. Admin opens Financial > Budgets > [Year] budget
2. Scrolls past the metadata/quotas section
3. **New sections (below existing quotas card):**
   - **Budget Execution** — category table with progress bars
   - **Income Summary** — collection vs. invoiced card
   - **Reserve Fund Summary** — year opening/closing balance card
   - **Overall Execution** — summary card with total planned/actual/variance

### Flow 4: Generate a budget execution report

1. Admin navigates to Financial > Reports
2. Selects **Budget Execution** from Report Type dropdown (new option)
3. Selects fiscal year
4. Previews the structured report on screen
5. Exports as PDF (A4) or CSV

---

## Screen layouts

---

### Screen 1: Budget Wizard — Step 1 "Orçamento" incl. Planned Expenses (Issue #232, revised #311)

- **Route:** `/{locale}/financial/budgets/new`
- **Purpose:** Capture the budget's fiscal year and annual amount, and (on
  the same screen) let the admin define named budget categories with
  planned amounts for the fiscal year. Enables execution tracking later.
- **Step position in wizard:** Step 1 of 4 — **Orçamento** (this screen,
  budget details + planned expenses) → Distribuição → Pré-visualização →
  Revisão. Editing an existing draft is 3 steps: Orçamento → Distribuição →
  Revisão (no standalone preview screen).

#### Step indicator (as shipped)

The wizard's `StepIndicator` shows 4 steps in create mode, using the i18n
keys `budgets.wizard.steps.budget` ("Orçamento"), `.distribution`
("Distribuição"), `.preview` ("Pré-visualização") and `.review` ("Revisão").
There is no separate `categories` step key — the planned-expenses editor is
part of Step 1, not its own step.

```
  ①  ─────  ②  ─────  ③  ─────  ④
Orçamento  Distribuição  Pré-visualização  Revisão
```

#### Full screen layout

```
┌─ PageHeader ──────────────────────────────────────────┐
│ Criar Orçamento Anual (or: Editar Rascunho de Orçamento)│
└───────────────────────────────────────────────────────┘

┌─ Step Indicator (4 steps, Step 1 active) ────────────┐
│  ●  ──────  ○  ──────  ○  ──────  ○                  │
│  Orçamento  Distribuição  Pré-visualização  Revisão    │
└───────────────────────────────────────────────────────┘

┌─ Card: Fiscal Year + Annual Amount ──────────────────┐
│  Ano Fiscal *            Valor Anual Ordinário (€) *  │
│  [ 2027          ]       [€ 12000.00         ]        │
└───────────────────────────────────────────────────────┘

┌─ Running Total Banner (amber if mismatch) ───────────┐
│ ⚠  Planned total: € 11.400,00 of € 12.000,00 annual  │
│    Remaining unplanned: € 600,00 → goes to "Others"   │
└───────────────────────────────────────────────────────┘

┌─ Card: Planned Expense Categories ──────────────────────────────┐
│                                                                   │
│  ┌─ toolbar ──────────────────────────────────────────────────┐  │
│  │  [+ Add Category]              [Copy from 2025 ▾]          │  │
│  └────────────────────────────────────────────────────────────┘  │
│                                                                   │
│  ┌─ Table ──────────────────────────────────────────────────┐    │
│  │  Name              Group         Planned Amount   Actions │    │
│  │  ────────────────────────────────────────────────────     │    │
│  │  Maintenance       Operations    € 4.200,00       [✎][🗑] │    │
│  │  Cleaning          Operations    € 1.800,00       [✎][🗑] │    │
│  │  Insurance         Admin         € 1.200,00       [✎][🗑] │    │
│  │  Elevator          Maintenance   € 2.100,00       [✎][🗑] │    │
│  │  Utilities         Operations    € 1.500,00       [✎][🗑] │    │
│  │  ────────────────────────────────────────────────────     │    │
│  │  Others (system)   —             —                [muted] │    │
│  │  ────────────────────────────────────────────────────     │    │
│  │  Total:                          € 10.800,00              │    │
│  └──────────────────────────────────────────────────────┘    │
│                                                                   │
└───────────────────────────────────────────────────────────────────┘

┌─ Skip guidance ──────────────────────────────────────┐
│  ℹ️  You can skip this step. All expenses will be     │
│     assigned to "Others" until categories are set.    │
└───────────────────────────────────────────────────────┘

┌─ Navigation ─────────────────────────────────────────┐
│  [← Back]                              [Next →]       │
└───────────────────────────────────────────────────────┘
```

#### Running total banner specification

| Condition                           | Banner state                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| No categories added (all to Others) | Neutral/info tone — `bg-muted/40 border-border` — "No planned categories yet. All expenses will flow to Others."                               |
| Total planned < annual amount       | Amber warning — `bg-status-warning/10 border-status-warning/30` — shows remaining amount going to Others                                       |
| Total planned = annual amount       | Success — `bg-status-success/10 border-status-success/30` — "Budget fully allocated"                                                           |
| Total planned > annual amount       | Danger — `bg-status-danger/10 border-status-danger/30` — "Total exceeds budget by € X,XX. Reduce planned amounts." (blocks navigation to Next) |

**Rationale:** The banner is always visible during editing. Admins are used to the concept of a budget envelope — the banner makes the allocation constraint immediately obvious without requiring mental math.

#### Category table: inline editing

Clicking the edit icon (✎) on a row converts it to an inline edit row (not a modal). This keeps the admin in context while editing:

```
┌─ Inline edit row ───────────────────────────────────────────────┐
│  [Name input         ] [Group select ▾] [€ Amount input] [✓][✗] │
└─────────────────────────────────────────────────────────────────┘
```

- **Name:** free text input, max 80 chars, required
- **Group:** shadcn/ui `Select`, options pre-populated with existing group values from this budget + a "New group..." option that converts the select to a text input inline. Group is optional (can be left blank).
- **Planned Amount:** number input with `€` prefix, required, `> 0`
- **Confirm (✓):** saves the inline edit, returns to display row
- **Cancel (✗):** discards changes, returns to original display row

Only one row can be in edit mode at a time. If the user clicks edit on another row while one is already open, auto-save or prompt with "Save current changes first."

**Add Category button:** Opens a new blank inline edit row at the bottom of the table (above the "Others" row). Same inline edit pattern.

**Delete:** Confirmation is inline — clicking 🗑 shows a mini confirm UI within the row: "Delete [Name]? [Yes] [No]". No separate modal. System "Others" category cannot be deleted (action button hidden entirely for that row).

#### "Others" system category visual treatment

The "Others" row is always the last data row, separated by a divider, and rendered with a visually distinct style:

- Background: `bg-muted/30`
- Text: `text-muted-foreground italic`
- Name: "Others" with a `Badge` (variant `secondary`, text "system") to its right
- Group column: em-dash (`—`)
- Planned Amount column: em-dash (`—`) — Others absorbs the remainder, so no fixed amount
- Actions: no edit or delete icons; instead a lock icon (`🔒`, `text-muted-foreground`) with `title="System category — cannot be edited or deleted"`

```
│  Others (system)  ─  ─  🔒 │
```

#### "Copy from [Year]" button

- Dropdown button with chevron, positioned right in the toolbar row
- Label: `budgets.categories.copyFrom` — "Copy from [Year]" where Year = most recent previous budget that has categories
- If no previous budget with categories exists, button is hidden (not disabled)
- On click: loads a small popover/dropdown listing available source years. Selecting a year triggers a confirmation: "Copy N categories from [Year]? This will replace your current categories." [Cancel] [Copy]
- After copy: the table refreshes with copied categories; the banner recalculates. A toast confirms: "X categories copied from [Year]."

#### Skip-step guidance

Below the card, a muted info callout (not a warning, no icon color):

```
i  You can skip this step — click Next without adding categories.
   All expenses will be assigned to "Others" until you add categories.
```

This is always visible, non-dismissable, and does not block navigation.

#### States

- **Empty state (no categories yet):** Table shows only the "Others" row and a centered empty state message: "No expense categories yet. Click '+ Add Category' to start planning." CTA button within the empty state area repeats the "+ Add Category" action.
- **Loading (copy from year in progress):** Spinner replaces the copy button temporarily. Table rows show skeleton placeholders.
- **Error state (save inline edit fails):** Red border on the inline edit row + error message below the row. Does not close the edit row.
- **Validation error (amount > budget):** Banner switches to danger state; Next button is disabled with tooltip "Reduce planned amounts before continuing."

---

### Screen 2: Expense Form — Budget Category field (Issue #233)

- **Route:** `/{locale}/financial/expenses/new` and `/{locale}/financial/expenses/[id]/edit`
- **Purpose:** Allow the admin to optionally link an expense to a budget category for execution tracking.

#### Field placement

The Budget Category field is inserted **between** the existing `Category` field (expense type: Maintenance, Cleaning, etc.) and the `Description` field:

```
┌─ Card: Expense details ──────────────────────────────┐
│                                                        │
│  Category *                                            │
│  [Select expense category      ▾]                      │
│                                                        │
│  Budget Category  (optional)                           │  ← NEW
│  [Select budget category       ▾]  [ℹ badge?]         │  ← NEW
│                                                        │
│  Description *                                         │
│  [textarea...]                                         │
│                                                        │
│  Amount (€) *                                          │
│  [         ]                                           │
│  ...                                                   │
└───────────────────────────────────────────────────────┘
```

#### Conditional display rules

- **Field is shown** only when there is an active `AnnualBudget` for the condominium whose fiscal year matches the expense's year. The fiscal year is inferred from the expense `Date` field (which the admin fills first, or defaults to today).
- When the `Date` changes (on blur), the UI re-evaluates whether to show/hide the Budget Category field. If the field was populated and the new date is outside the active budget year, the field is hidden and the value is cleared, with a brief amber inline notice: "Date is outside the active budget year — budget category cleared."
- **Field is hidden** (not shown at all) when: no active budget exists, or the expense date is outside any active budget's fiscal year. This avoids confusing the admin with an irrelevant field.

**Rationale:** Conditional display over always-disabled is preferred because a disabled field with no explanation is confusing. If there's no active budget, the field has no purpose.

#### Budget Category select dropdown

- shadcn/ui `Select` component
- Label: `budgets.categories.budgetCategory` — "Budget Category"
- Sublabel: `(optional)` in `text-muted-foreground text-sm`
- Placeholder: "Assign to budget category (optional)"
- **Option list:**
  - Regular categories listed first, sorted alphabetically
  - "Others" system category listed last, separated by a visual divider within the dropdown
  - "Others" option styled with italic text and `text-muted-foreground` within the dropdown

```
┌─ Select dropdown ─────────────────────────────┐
│ Cleaning                                       │
│ Elevator                                       │
│ Insurance                                      │
│ Maintenance                                    │
│ Utilities                                      │
│ ─────────────────────────────────────          │
│ Others (system)    [italic, muted]             │
└────────────────────────────────────────────────┘
```

#### "Others" badge in expense listing

In the existing expenses list table, when a linked expense has `budgetCategory.isSystem = true` (i.e., "Others"), a badge is shown next to the budget category name:

```
Budget Category column:  Others  [system badge]
```

- Badge: shadcn/ui `Badge`, variant `secondary`, text "system", compact size
- Color: `bg-muted text-muted-foreground`
- Shown only for system categories — named categories have no badge

#### States

- **Field hidden (no active budget):** Field is not rendered. No empty space visible.
- **Field visible, no selection:** Placeholder text shown. Expense will be auto-assigned to "Others" on save.
- **Field visible, "Others" selected explicitly:** Same as no selection functionally, but the admin's explicit choice is respected.
- **Date changes, field cleared:** Amber inline notice for 3 seconds, then notice fades. Field reverts to placeholder.
- **Loading (fetching categories after date change):** Small inline spinner next to the select while categories load. Prevents interaction until resolved.

---

### Screen 3: Budget Detail Page — Execution Monitoring (Issue #235)

- **Route:** `/{locale}/financial/budgets/[id]`
- **Purpose:** Show planned vs. actual execution per category, income collection status, reserve fund summary, and overall execution health.

#### Page layout additions

The new execution sections are appended **below** the existing "Quotas" card and "Version History" card. They are only displayed when the budget `status = ACTIVE` (not for DRAFT or SUPERSEDED).

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Budget 2026                    [Revise Budget]         │
└───────────────────────────────────────────────────────┘

[existing: Budget Metadata Card]
[existing: Quotas Card]
[existing: Version History Card]

─── NEW SECTIONS BELOW (ACTIVE budget only) ───────────

┌─ Section header ─────────────────────────────────────┐
│ Budget Execution                 (heading-3)          │
│ As of May 2026 — 4/12 months elapsed                  │
└───────────────────────────────────────────────────────┘

┌─ Budget Execution Card ──────────────────────────────┐  ← full width
│ [Category execution table — see below]                │
└───────────────────────────────────────────────────────┘

┌─ Grid: 2 columns desktop / 1 column mobile ──────────┐
│ ┌──────────────────────┐ ┌──────────────────────┐    │
│ │ Income Summary Card  │ │ Reserve Fund Card    │    │
│ └──────────────────────┘ └──────────────────────┘    │
└───────────────────────────────────────────────────────┘

┌─ Overall Execution Summary Card ─────────────────────┐  ← full width
└───────────────────────────────────────────────────────┘
```

**Responsive grid:**

- Desktop (≥1024px): Income Summary + Reserve Fund side-by-side (`grid-cols-2 gap-4`)
- Tablet (768–1023px): `grid-cols-2 gap-4` (still side by side, cards taller)
- Mobile (<768px): `grid-cols-1` (stacked)

---

#### Budget Execution Card — Category table

```
┌─ Card: Budget Execution ──────────────────────────────────────────────────────┐
│                                                                                 │
│  Category            Group        Planned      Actual     Variance   Progress  │
│  ───────────────────────────────────────────────────────────────────────────   │
│  [Group: Operations] ──────────────────────────────────────────────────────    │
│    Maintenance        Operations  € 4.200,00  € 1.840,00  +€2.360  ████░░ 44% │
│    Cleaning           Operations  € 1.800,00  €   520,00  +€1.280  ████░░ 29% │
│    Utilities          Operations  € 1.500,00  €   890,00  +€  610  █████░ 59% │
│  [Group: Admin] ────────────────────────────────────────────────────────────   │
│    Insurance          Admin       € 1.200,00  € 1.200,00  €     0  ████████100%│
│  [Group: Maintenance] ──────────────────────────────────────────────────────   │
│    Elevator           Maintenance € 2.100,00  € 2.050,00  +€   50  ███████ 98% │
│  ───────────────────────────────────────────────────────────────────────────   │
│  Others               —           —           €   320,00   —        —          │
│  ───────────────────────────────────────────────────────────────────────────   │
│  Total                            €10.800,00  € 6.820,00  +€3.980  ████░░ 63% │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

**Table columns:**

| Column   | Width    | Content                               | Notes                                                               |
| -------- | -------- | ------------------------------------- | ------------------------------------------------------------------- |
| Category | flexible | Category name                         | Bold for group header rows                                          |
| Group    | 120px    | Group name                            | Hidden on mobile (absorbed into category name display)              |
| Planned  | 110px    | `€ X.XXX,XX`                          | tabular-nums, right-aligned                                         |
| Actual   | 110px    | `€ X.XXX,XX`                          | tabular-nums, right-aligned                                         |
| Variance | 110px    | `+€ X.XXX,XX` or `−€ X.XXX,XX`        | Green when positive (under budget), red when negative (over budget) |
| Progress | 160px    | Color-coded progress bar + percentage | See color scheme below                                              |

**Progress bar color scheme:**

| Execution rate | Bar color token            | Meaning             |
| -------------- | -------------------------- | ------------------- |
| 0–74%          | `--status-success` (green) | On track            |
| 75–90%         | `--status-warning` (amber) | Approaching limit   |
| >90%           | `--status-danger` (red)    | Near or over budget |

Progress bar: shadcn/ui `Progress` component with dynamic `className` based on the rate threshold. Width fills the 160px column; percentage text is right of the bar.

**Group header rows:**

- Full-width row spanning all columns
- Background: `bg-muted/50`
- Text: group name in `text-sm font-semibold text-muted-foreground`
- Not clickable, not interactive
- Groups are sorted alphabetically; categories within each group sorted alphabetically

**"Others" row (last, after all groups):**

- Separated from named categories by a visual divider (`border-t border-border`)
- Styled with `bg-muted/30`, all cells `text-muted-foreground italic`
- Name: "Others" with `Badge` variant `secondary` "system" (same pattern as expense listing)
- Planned and Variance columns: em-dash (`—`) — Others has no planned amount
- Progress bar: not shown (`—`)
- Actual column: sum of all expenses assigned to this budget's Others category

**"No categories" state:**

When a budget was created without any categories, show a single row spanning all columns:

```
│  No expense categories defined for this budget.               │
│  [Add categories →]  (link to budget edit if status=DRAFT,    │
│                        or inline category management if ACTIVE)│
```

**Mobile behavior:**

- Group column hidden on mobile (`hidden sm:table-cell`)
- Group membership shown as a muted sub-label below the category name: `text-xs text-muted-foreground`
- Progress bar replaced by just the percentage in a colored Badge

---

#### Income Summary Card

```
┌─ Card: Income Summary ────────────────────────────────┐
│ CardTitle: "Income"                                    │
│                                                        │
│  Invoiced (budget year)         € 36.000,00            │
│                                                        │
│  Collected — Ordinary       € 27.000,00  (75%)  ████  │
│  Collected — Extraordinary  €  2.100,00   (6%)  █░░░  │
│  Collected — Reserve Fund   €  8.700,00  (24%)  ████  │
│  Penalty Income             €    450,00   (+)          │
│                                                        │
│  ─────────────────────────────────────                 │
│  Total Collected            € 38.250,00  ✓ 106%        │
│                                                        │
│  Outstanding                €  3.200,00                │
│  Overdue                    €  1.800,00  🔴             │
│                                                        │
└───────────────────────────────────────────────────────┘
```

**Data mapping:**

| Row                       | Source                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| Invoiced (budget year)    | Sum of all Quota.totalAmount for this AnnualBudget (type=ORDINARY + EXTRAORDINARY; RF separate row) |
| Collected — Ordinary      | Payments on BUDGET charges where quota.type=ORDINARY                                                |
| Collected — Extraordinary | Payments on BUDGET charges where quota.type=EXTRAORDINARY                                           |
| Collected — Reserve Fund  | Payments on quota.type=RESERVE_FUND charges                                                         |
| Penalty Income            | Payments on PENALTY charges for this fiscal year                                                    |
| Total Collected           | Sum of all four collection rows                                                                     |
| Outstanding               | Sum of pending/partial charges for this budget year                                                 |
| Overdue                   | Sum of overdue charges for this budget year                                                         |

**Inline progress bars:** Each "Collected" row has a compact inline bar (same `Progress` component, `h-1.5`, `w-16`) rendered after the percentage. Color: `--status-success` always (income bars are always green — they represent progress toward full collection, not overage risk).

**"Over-collected" state:** When Total Collected > Invoiced (can happen if penalties are large), the percentage shows `> 100%` with a `Badge` variant `success` and no warning — this is a good outcome.

---

#### Reserve Fund Year Summary Card

```
┌─ Card: Reserve Fund ──────────────────────────────────┐
│ CardTitle: "Reserve Fund"                              │
│                                                        │
│  Opening Balance (Jan 2026)     €  8.150,00            │
│  + Contributions (YTD)          €  1.200,00            │
│  − Disbursements (YTD)          €      0,00            │
│  ─────────────────────────────────────                 │
│  Closing Balance (projected)    €  9.350,00            │
│                                                        │
│  Year-end target (10%)          €  3.600,00  ✓ Met     │
│                                                        │
│  [View full reserve fund →]                            │
└───────────────────────────────────────────────────────┘
```

**Data mapping:**

| Row                         | Source                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------- |
| Opening Balance             | `ReserveFund.balance` as of Jan 1 of fiscal year (or budget activation date)          |
| Contributions YTD           | Sum of payments on `quota.type=RESERVE_FUND` charges for this budget year to date     |
| Disbursements YTD           | Reserved for follow-up epic (always € 0,00 in V1) — show the row with a `(none)` note |
| Closing Balance (projected) | Opening + Contributions − Disbursements                                               |
| Year-end target             | `AnnualBudget.reserveFundPercentage` × `ordinaryAnnualAmount`                         |

**Target met/not met:**

- Met: `text-status-success` + check icon
- Not met: `text-status-warning` + warning icon + "Projected shortfall: € X,XX"

**Disbursements note:** Since disbursements are deferred to a follow-up epic, display a `(none)` label in muted text next to the € 0,00 amount. Do not hide the row — this makes the card structure stable for when disbursements are added.

**"View full reserve fund →" link:** Routes to `/{locale}/financial/reserve-fund` (existing page from Epic 4).

---

#### Overall Execution Summary Card

```
┌─ Card: Overall Execution ─────────────────────────────┐
│ CardTitle: "Budget Execution — [Year]"                 │
│                                                        │
│  4 of 12 months elapsed (33%)                          │
│                                                        │
│  ┌─────────────────────────────────────────────────┐   │
│  │ Total Planned Expenses     € 10.800,00          │   │
│  │ Total Actual Expenses (YTD)  €  6.820,00        │   │
│  │ Remaining Budget             €  3.980,00  ✓     │   │
│  │                                                  │   │
│  │ Execution Rate               63%                 │   │
│  │ Expected Rate (by month)     33%                 │   │
│  │                                                  │   │
│  │ Status: ████████░░░░░░  Ahead of schedule        │   │
│  └─────────────────────────────────────────────────┘   │
│                                                        │
└───────────────────────────────────────────────────────┘
```

**Execution status logic:**

| Condition                                         | Status label                    | Status color                    |
| ------------------------------------------------- | ------------------------------- | ------------------------------- |
| Execution rate ≤ expected rate × 1.10             | "On track"                      | `--status-success`              |
| Execution rate between expected × 1.10 and × 1.25 | "Slightly over pace"            | `--status-warning`              |
| Execution rate > expected rate × 1.25             | "Over pace — review categories" | `--status-danger`               |
| Execution rate < expected rate × 0.75             | "Under pace"                    | `--status-info` (blue, neutral) |

**Expected rate** = `(elapsed months / 12) × 100`. This is a simple pacing metric, not a seasonality-aware projection.

**Large progress bar:** Full-width `Progress` component (`h-3`) below the status label. Color follows the status color scheme above. Text overlaid: "X% executed".

---

### Screen 4: Reports Page — Budget Execution Report (Issue #236)

- **Route:** `/{locale}/financial/reports` (existing page, enhanced)
- **Purpose:** Generate a structured report of budget execution for audit, meeting presentation, or accountant handover.

#### Report type selector addition

In the existing Report Type `Select` dropdown, add "Budget Execution" as a new option after the existing types:

```
┌─ Select: Report Type ─────────────────────────────────┐
│ Balance Sheet                                          │
│ Payment List                                          │
│ Expense List                                          │
│ ─────────────────────────────────────                 │
│ Budget Execution          ← NEW                        │
└───────────────────────────────────────────────────────┘
```

#### Period controls for Budget Execution report

When "Budget Execution" is selected, the period control changes from a date range picker to a **fiscal year selector**:

```
┌─ Report Selector (Budget Execution mode) ────────────┐
│                                                        │
│  Report Type   [Budget Execution          ▾]           │
│                                                        │
│  Fiscal Year   [2026                      ▾]           │
│                (dropdown: available budget years)      │
│                                                        │
│  [Generate Report]                                     │
│                                                        │
└───────────────────────────────────────────────────────┘
```

The fiscal year dropdown lists only years that have an existing AnnualBudget (any status). Default to the most recent active budget year.

#### Report preview layout

```
┌─ Report Preview ─────────────────────────────────────────────┐
│                                                                │
│  Budget Execution Report — Fiscal Year 2026                   │
│  As of 2 May 2026 (4 months elapsed)                          │
│                                                                │
│  EXPENSE CATEGORIES                                           │
│  ─────────────────────────────────────────────────────────    │
│  Category          Group        Planned      Actual    %      │
│  Maintenance       Operations  € 4.200,00  € 1.840,00  44%   │
│  Cleaning          Operations  € 1.800,00  €   520,00  29%   │
│  Utilities         Operations  € 1.500,00  €   890,00  59%   │
│  Insurance         Admin       € 1.200,00  € 1.200,00 100%   │
│  Elevator          Maintenance € 2.100,00  € 2.050,00  98%   │
│  Others            —           —           €   320,00   —     │
│  ─────────────────────────────────────────────────────────    │
│  TOTAL EXPENSES               €10.800,00  € 6.820,00  63%    │
│                                                                │
│  INCOME                                                        │
│  ─────────────────────────────────────────────────────────    │
│  Invoiced (ordinary + extraordinary)       € 36.000,00        │
│  Collected (ordinary)                      € 27.000,00  75%   │
│  Collected (extraordinary)                 €  2.100,00   6%   │
│  Collected (reserve fund)                  €  8.700,00  24%   │
│  Penalty income                            €    450,00        │
│  Total collected                           € 38.250,00 106%   │
│  Outstanding                               €  3.200,00        │
│  Overdue                                   €  1.800,00        │
│                                                                │
│  RESERVE FUND                                                  │
│  ─────────────────────────────────────────────────────────    │
│  Opening balance (Jan 2026)                €  8.150,00        │
│  Contributions YTD                         €  1.200,00        │
│  Disbursements YTD                         €      0,00        │
│  Closing balance (projected)               €  9.350,00        │
│  Year-end target                           €  3.600,00 ✓ Met  │
│                                                                │
│  EXECUTION SUMMARY                                            │
│  ─────────────────────────────────────────────────────────    │
│  Total planned expenses                    €10.800,00         │
│  Total actual expenses (YTD)               €  6.820,00        │
│  Remaining budget                          €  3.980,00        │
│  Execution rate                            63% (expected: 33%)│
│  Status                                    Ahead of schedule  │
│                                                                │
│                   [📄 Export PDF]  [📊 Export CSV]            │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

#### PDF A4 document structure

The PDF uses the same `@react-pdf/renderer` pattern as `components/pdf/receipt-template.tsx`.

**Document layout (A4 portrait):**

```
┌─ PDF Page (A4 portrait, 20mm margins) ─────────────────────────────────────┐
│                                                                               │
│  HEADER BLOCK                                                                 │
│  ┌──────────────────────────────────────────────────────────────────────┐    │
│  │ Condominium Name               Logo placeholder (text-only for V1)   │    │
│  │ Fiscal ID · Address                                                   │    │
│  │ ────────────────────────────────────────────────────────────────────│    │
│  │ BUDGET EXECUTION REPORT                        Fiscal Year: 2026     │    │
│  │ Generated: 2 May 2026                          Months elapsed: 4/12  │    │
│  └──────────────────────────────────────────────────────────────────────┘    │
│                                                                               │
│  SECTION 1: EXPENSE CATEGORIES                                                │
│  ┌ category table: Name | Group | Planned | Actual | Variance | % ──────┐   │
│  │ [group header row: bold, shaded]                                       │   │
│  │ [category rows]                                                        │   │
│  │ [Others row: italic]                                                   │   │
│  │ [Total row: bold]                                                      │   │
│  └────────────────────────────────────────────────────────────────────────┘   │
│                                                                               │
│  SECTION 2: INCOME SUMMARY                                                    │
│  ┌ two-column layout ──────────────────────────────────────────────────┐    │
│  │ [income rows with amounts right-aligned]                              │    │
│  └──────────────────────────────────────────────────────────────────────┘    │
│                                                                               │
│  SECTION 3: RESERVE FUND                                                      │
│  ┌ reserve fund rows ──────────────────────────────────────────────────┐    │
│  └──────────────────────────────────────────────────────────────────────┘    │
│                                                                               │
│  SECTION 4: EXECUTION SUMMARY                                                 │
│  ┌ summary highlight box ──────────────────────────────────────────────┐    │
│  │ Execution Rate: 63%  Expected: 33%  Status: Ahead of schedule        │    │
│  └──────────────────────────────────────────────────────────────────────┘    │
│                                                                               │
│  FOOTER: Page 1 of N · Confidential · Generated by CondoGest               │
│                                                                               │
└───────────────────────────────────────────────────────────────────────────────┘
```

**PDF-specific styling:**

- Font: embedded Inter (matching web app)
- Section headings: all-caps, `--primary` navy color, 10pt, with a bottom border line
- Amounts: right-aligned, tabular-nums, 9pt
- Group header rows in category table: `#F1F5F9` background (light slate)
- "Others" row: italic text
- Total rows: bold, slight top border
- Execution Summary box: light navy background (`#EFF2F8`), slightly larger text
- Progress bars: NOT included in PDF (bars don't render well in static PDF); use percentage text only
- Variant column sign: use proper minus sign (U+2212) not hyphen

**CSV export structure:**

Two tabs / two separate CSV sections (using blank rows as separators):

```
Section: EXPENSE CATEGORIES
Category, Group, Planned Amount (EUR), Actual Amount (EUR), Variance (EUR), Execution %
...

Section: INCOME
Label, Amount (EUR), Percentage
...

Section: RESERVE FUND
Label, Amount (EUR)
...

Section: EXECUTION SUMMARY
Metric, Value
...
```

---

## Design tokens / references

### Component mapping

| UI element                            | Component                                                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wizard step indicator                 | Existing `StepIndicator` component (budget-wizard-client.tsx) — 4 steps in create mode (`budget`, `distribution`, `preview`, `review`), 3 in edit mode (no `preview`) |
| Running total banner                  | shadcn/ui `Alert` component, `variant="default"` with dynamic border/background classes                                                                               |
| Category table (wizard)               | shadcn/ui `Table` with inline edit row                                                                                                                                |
| Category progress table (detail)      | shadcn/ui `Table` with group header rows                                                                                                                              |
| Progress bars                         | shadcn/ui `Progress` component                                                                                                                                        |
| Budget category select (expense form) | shadcn/ui `Select`                                                                                                                                                    |
| KPI-style cards                       | shadcn/ui `Card` + `CardHeader` + `CardContent`                                                                                                                       |
| "Others" badge                        | shadcn/ui `Badge` variant `secondary`                                                                                                                                 |
| Copy from year popover                | shadcn/ui `DropdownMenu` → confirmation inline or `AlertDialog`                                                                                                       |
| Execution status badge                | shadcn/ui `Badge` with color variants                                                                                                                                 |

### Color tokens

| Use                              | Token                                           |
| -------------------------------- | ----------------------------------------------- |
| Progress bar 0–74% (on track)    | `--status-success` (`#22C55E`)                  |
| Progress bar 75–90% (warning)    | `--status-warning` (`#F59E0B`)                  |
| Progress bar >90% (danger)       | `--status-danger` (`#EF4444`)                   |
| Over-budget variance             | `--status-danger`                               |
| Under-budget variance (good)     | `--status-success`                              |
| "Others" row background          | `bg-muted/30`                                   |
| "Others" row text                | `text-muted-foreground italic`                  |
| Group header row background      | `bg-muted/50`                                   |
| Warning banner (running total)   | `bg-status-warning/10 border-status-warning/30` |
| Danger banner (over budget)      | `bg-status-danger/10 border-status-danger/30`   |
| Success banner (fully allocated) | `bg-status-success/10 border-status-success/30` |

### i18n key namespaces

- `budgets.wizard.steps.*` — step labels: `budget`, `distribution`, `preview`, `review` (no separate `categories` step key — planned expenses render inline within the `budget` step)
- `budgets.categories.*` — all category management strings
  - `budgets.categories.addCategory`
  - `budgets.categories.copyFrom`
  - `budgets.categories.othersSystem`
  - `budgets.categories.othersSystemBadge`
  - `budgets.categories.budgetCategory`
  - `budgets.categories.runningTotal.*`
  - `budgets.categories.skipGuidance`
- `budgets.execution.*` — execution monitoring strings
  - `budgets.execution.title`
  - `budgets.execution.asOf`
  - `budgets.execution.planned`
  - `budgets.execution.actual`
  - `budgets.execution.variance`
  - `budgets.execution.progress`
  - `budgets.execution.status.*` (onTrack, slightlyOverPace, overPace, underPace)
  - `budgets.execution.income.*`
  - `budgets.execution.reserveFund.*`
  - `budgets.execution.overall.*`
- `reports.types.budgetExecution` — report type label

---

## Accessibility notes

### Wizard step 2 (category table)

- Table has `<caption>` with i18n text describing the table purpose (screen-reader only, `sr-only` class)
- Column headers use `<th scope="col">`
- Inline edit rows announce state change: `aria-live="polite"` on the table container region, so screen readers announce when a row enters/exits edit mode
- Delete mini-confirm within row: uses `role="alert"` so the confirmation text is immediately announced
- Running total banner: `role="status"` so currency updates are announced as the admin types
- Progress bars: `aria-valuenow`, `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-label="[Category name] execution: X%"` on each `Progress` element

### Expense form budget category field

- Label is associated via `htmlFor` / `id`
- When field appears/disappears due to date change, the change is announced via `aria-live="polite"` on a wrapper
- The amber notice when category is cleared uses `role="alert"`

### Execution monitoring (budget detail)

- Group header rows: `role="rowgroup"` is handled by `<tbody>` natively; group header cells use `scope="row"` with `aria-label="Group: [name]"`
- Progress bars: same `aria-valuenow` pattern as above
- Status badges include text content, not color alone
- Monetary values use `aria-label` with full formatted amount for screen readers where the visual formatting (`€ 1.200,00`) might be read inconsistently

### Reports page

- "Budget Execution" option in Report Type select has a clear text label, no icon-only
- When report type changes to Budget Execution, the Fiscal Year selector appears — announce the change via `aria-live="polite"` on the controls region
- PDF export button: `aria-label="Export budget execution report as PDF"`
- CSV export button: `aria-label="Export budget execution report as CSV"`

### Keyboard navigation

- Inline edit rows: Tab moves through Name → Group → Amount → Confirm → Cancel
- Confirm (✓) is reachable via Enter key when focus is within the inline edit row
- Cancel (✗) is reachable via Escape key
- "Copy from year" dropdown follows standard keyboard dropdown patterns (Enter/Space to open, arrow keys to navigate, Enter to select, Escape to close)

---

## Open questions

1. **Group management scope:** The spec defines "Group" as a free-text field per category (with autocomplete from existing group values). If the PM wants groups to be a managed entity (create/rename/delete groups separately), that is a scope expansion — not included here. Current design: groups are inferred from category data only. [question for Tech Lead PM — non-blocking for implementation]

2. **Copy-from-year: category matching strategy:** When copying categories from a previous year, if a category name already exists in the current year (e.g., from a partial setup), should it be replaced or skipped? Recommendation: skip existing, add only new ones. Confirm with Tech Lead PM. [question — non-blocking, implement as "replace all" initially]

3. **Execution report: partial-year scenario:** The spec designs for a mid-year "as of date" display. For a budget that was activated mid-year (e.g., March), the "months elapsed" calculation should start from the activation month, not January. Confirm this interpretation with Tech Lead PM before implementation. [question — may affect calculation in service layer]

4. **Disbursements row in Reserve Fund card:** The spec shows `€ 0,00 (none)` for V1. When the disbursements epic ships, this row needs to become a live data row. Confirm that the service layer will be extended and the frontend only needs to consume the new field — no redesign needed. [question for Tech Lead PM — non-blocking]

5. **Budget category field on expense form — which budget to use:** When an expense is dated in a year with multiple budget versions (e.g., original + revision), which budget's categories are offered? Recommendation: categories from the currently ACTIVE budget for that fiscal year. [question for Tech Lead PM — may be a backend concern only]
