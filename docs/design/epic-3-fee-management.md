# Design Spec — Fee Management (Epic 3)

> **Epic:** #17 — Fee Management (Quotas & Charges)
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 2 Unit & Owner Management

---

## User goal

The administrator needs to create condominium fees (ordinary, extraordinary, reserve fund), choose how to distribute them among units (by permilage, equally, or custom amounts), and track collection status. This is the core financial workflow — it must be clear, error-resistant, and mathematically precise.

---

## User flows

### Flow 1: Create a monthly ordinary fee
1. Admin navigates to **Financial > Fees**
2. Clicks **"+ Create Fee"**
3. **Step 1 — Fee Details:** Selects type (Ordinary), enters description ("Monthly fee — April 2026"), total amount (€3.000,00), period, due date, toggles "Recurring" on
4. **Step 2 — Distribution:** Selects method (By Permilage). System auto-calculates each unit's share. Admin reviews the preview table showing each unit's amount.
5. **Step 3 — Review & Confirm:** Summary of the fee. Admin confirms.
6. System generates Charges for all active units → success toast → redirected to fee detail page

### Flow 2: Create a custom extraordinary fee
1. Same start as Flow 1
2. Step 1: Type = Extraordinary, description ("Elevator repair — approved at meeting 12/2025")
3. Step 2: Distribution = Custom → admin manually enters each unit's amount. Running total shown. Warning if total doesn't match fee amount.
4. Step 3: Review & confirm

### Flow 3: Review collection status
1. Admin opens fee detail page
2. Sees overall progress bar (€ collected / € total)
3. Table of all charges: unit, amount due, amount paid, status (PAID/PARTIAL/PENDING/OVERDUE)
4. Can click into individual charges to see payment details

---

## Screen layouts

### Fee Creation Wizard

**Why a wizard?** The fee creation involves three distinct decision stages (details → distribution → review). A wizard prevents the user from feeling overwhelmed by a single large form, and ensures they review the distribution before committing.

```
┌─ Step Indicator ─────────────────────────────────────┐
│  ● Fee Details  ─── ○ Distribution ─── ○ Review      │
└──────────────────────────────────────────────────────┘

=== STEP 1: Fee Details ===

┌─ Card ───────────────────────────────────────────────┐
│                                                       │
│  Fee Type *       (○) Ordinary                        │
│                   (○) Extraordinary                   │
│                   (○) Reserve Fund                    │
│                                                       │
│  Description *    [Monthly fee — April 2026_______]   │
│                                                       │
│  Total Amount *   [€ ________]                        │
│                                                       │
│  Period Start *   [📅 01/04/2026]                     │
│  Period End *     [📅 30/04/2026]                     │
│                                                       │
│  Due Date *       [📅 10/04/2026]                     │
│                                                       │
│  ☑ Recurring monthly fee                              │
│    ℹ️ A new fee will be auto-generated each month     │
│                                                       │
│                              [Cancel]  [Next →]       │
└──────────────────────────────────────────────────────┘
```

```
=== STEP 2: Distribution ===

┌─ Card ───────────────────────────────────────────────┐
│                                                       │
│  Distribution Method *                                │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ │
│  │ By Permilage │ │    Equal     │ │    Custom    │ │
│  │              │ │              │ │              │ │
│  │ Proportional │ │ Same amount  │ │ Manual entry │ │
│  │ to ownership │ │ per unit     │ │ per unit     │ │
│  │   ✓ Active   │ │              │ │              │ │
│  └──────────────┘ └──────────────┘ └──────────────┘ │
│                                                       │
│  ┌─ Preview ─────────────────────────────────────┐   │
│  │ Unit  │ Owner        │ ‰     │ Amount         │   │
│  │───────┼──────────────┼───────┼────────────────│   │
│  │ A     │ João Silva   │ 150   │ € 450,00       │   │
│  │ B     │ Maria Costa  │ 150   │ € 450,00       │   │
│  │ C     │ Pedro Ltd    │ 200   │ € 600,00       │   │
│  │ D     │ Ana Martins  │ 150   │ € 450,00       │   │
│  │ ...   │              │       │                │   │
│  ├───────────────────────────────┼────────────────│   │
│  │                   Total:     │ € 3.000,00  ✓  │   │
│  └───────────────────────────────┴────────────────┘   │
│                                                       │
│  ℹ️ Amounts calculated from permilage ratios.         │
│     Rounding applied to last unit to match total.     │
│                                                       │
│                         [← Back]  [Next →]            │
└──────────────────────────────────────────────────────┘
```

**Distribution method selection:** Card-style radio buttons (large clickable cards) rather than a simple dropdown. This is a critical decision — the admin must understand what each method does.

**Custom method variant:** When "Custom" is selected, the Amount column becomes editable inputs. Running total updates live. Warning badge appears if total doesn't match the fee amount.

```
=== STEP 3: Review & Confirm ===

┌─ Card ───────────────────────────────────────────────┐
│  Review Fee                                           │
│                                                       │
│  Type:         Ordinary                               │
│  Description:  Monthly fee — April 2026               │
│  Total:        € 3.000,00                             │
│  Distribution: By Permilage                           │
│  Period:       01/04/2026 – 30/04/2026                │
│  Due Date:     10/04/2026                             │
│  Recurring:    Yes (monthly)                          │
│  Units:        10 active units                        │
│                                                       │
│  ⚠️ This will generate 10 charges. This action cannot │
│  be undone for charges that have been paid.            │
│                                                       │
│                     [← Back]  [Create Fee]            │
└──────────────────────────────────────────────────────┘
```

### Fee Listing Page

- **Route:** `/admin/financial/fees`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Fees                                  [+ Create Fee] │
│ Manage condominium quotas and charges                 │
└──────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────┐
│ [🔍 Search...]  [Type ▾]  [Status ▾]  [Year ▾] [↺]  │
└──────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────┐
│ Description       │ Type     │ Total     │ Collected │ Status │ Due Date  │ ⋮│
│───────────────────┼──────────┼───────────┼───────────┼────────┼───────────┼──│
│ Monthly Apr 2026  │ Ordinary │ €3.000,00 │ €1.950,00 │ ██░ 65%│ 10/04/26  │ ⋮│
│ Monthly Mar 2026  │ Ordinary │ €3.000,00 │ €3.000,00 │ ████100%│ 10/03/26 │ ⋮│
│ Elevator Repair   │ Extra.   │ €5.000,00 │ €2.100,00 │ ██░ 42%│ 15/03/26  │ ⋮│
└──────────────────────────────────────────────────────┘
```

**Collection status column:** Mini progress bar + percentage. Color: green (>80%), amber (40-80%), red (<40%).

### Fee Detail Page

- **Route:** `/admin/financial/fees/[id]`

```
┌─ Breadcrumb ─────────────────────────────────────────┐
│ Financial > Fees > Monthly Apr 2026                   │
└──────────────────────────────────────────────────────┘

┌─ PageHeader ─────────────────────────────────────────┐
│ Monthly Fee — April 2026                  [Edit] [⋮] │
│ Ordinary • By Permilage • Due: 10/04/2026             │
└──────────────────────────────────────────────────────┘

┌─ Collection Progress ────────────────────────────────┐
│ ████████████████████░░░░░░░░░░  € 1.950,00 / € 3.000│
│ 65% collected  •  3 paid  •  5 pending  •  2 overdue │
└──────────────────────────────────────────────────────┘

┌─ Charges Table ──────────────────────────────────────┐
│ Unit │ Owner        │ Due      │ Paid     │ Status   │ ⋮│
│──────┼──────────────┼──────────┼──────────┼──────────┼──│
│ A    │ João Silva   │ €450,00  │ €450,00  │ ● PAID   │ ⋮│
│ B    │ Maria Costa  │ €450,00  │ €225,00  │ ● PARTIAL│ ⋮│
│ C    │ Pedro Ltd    │ €600,00  │ €0,00    │ ● OVERDUE│ ⋮│
│ D    │ Ana Martins  │ €450,00  │ €0,00    │ ● PENDING│ ⋮│
└──────────────────────────────────────────────────────┘
```

**Status badge colors:**
- PAID: green (success)
- PARTIAL: amber (warning)
- PENDING: gray (muted)
- OVERDUE: red (destructive)

**Row action (⋮):** "Register Payment" (quick link to payment flow for this charge), "View Details"

### Reserve Fund Panel

Appears on the Financial Dashboard (Epic 6) and as a section on the Reports page:

```
┌─ Reserve Fund ───────────────────────────────────────┐
│                                                       │
│  Current Balance        Minimum Required (10%)        │
│  € 8.450,00            € 3.600,00                    │
│  ✅ Above minimum                                     │
│                                                       │
│  Monthly Contribution: € 300,00                       │
│                                                       │
│  [Chart: 12-month evolution line chart]               │
│                                                       │
└──────────────────────────────────────────────────────┘
```

---

## Design tokens / references

- All components reference Epic 1 design system
- Distribution method cards: use `--card` bg with `--primary` border when selected
- Wizard step indicator: circles connected by line, active = `--primary`, completed = `--status-success`, upcoming = `--muted`
- Progress bars: segmented by status color (green=paid, amber=partial, gray=pending, red=overdue)
- Currency display: `CurrencyDisplay` component, right-aligned, tabular-nums

---

## Accessibility notes

- Wizard steps announced via `aria-label` ("Step 1 of 3: Fee Details")
- Distribution method cards are radio buttons semantically (`role="radiogroup"`)
- Preview table is a proper `<table>` with column headers
- Progress bar has `role="progressbar"` with `aria-valuenow` and `aria-valuemax`
- Status badges include text — color is not the only indicator
- Custom amount inputs labeled with "Amount for [unit identifier]"

---

## Open questions

1. **Rounding strategy:** When distributing by permilage, amounts may not divide evenly. Assign remainder to last unit? Largest unit? → *Recommendation: Assign rounding remainder to the largest permilage unit, with a note in the preview: "€0.01 rounding adjustment applied to Unit C"*
2. **Edit restrictions:** Can admin edit a fee after some charges are paid? → *Recommendation: Allow editing description and due date. Block editing amount/distribution for fees with any payments. Show clear message: "Cannot modify — payments have been recorded."*
3. **Inactive units:** Should inactive units be included in fee distribution? → *Recommendation: No. Only active units receive charges. Show note: "2 inactive units excluded."*
