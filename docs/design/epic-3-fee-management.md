# Design Spec — Fee Management (Epic 3)

> **Epic:** #17 — Fee Management (Annual Budget, Quotas & Charges)
> **Status:** Revised — Annual Budget Architecture
> **Designer:** Design-Agent
> **Revised:** 2026-04-12
> **Supersedes:** Previous spec dated 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 2 Unit & Owner Management

---

## User goal

The administrator needs to manage condominium fees through a structured annual budget model. For ordinary fees, they define an Annual Budget once per fiscal year, approve it after the AGM (Assembleia Geral de Condóminos), and the system materializes all 12 monthly quotas, their reserve-fund siblings, and all charges automatically. For extraordinary fees (e.g., lift repair), they use a separate wizard with flexible installment scheduling. The admin can revise an active budget mid-year to reflect AGM decisions. Throughout the year, they track collection status per unit, view any auto-generated penalty charges, apply unit credits, and monitor the reserve fund balance.

This is the core financial workflow — it must be clear, error-resistant, mathematically precise, and give the admin confidence that the system accurately reflects real-world decisions made at AGMs.

---

## User flows

### Flow 1: Create and activate an annual budget (DRAFT → ACTIVE)

1. Admin navigates to **Financial > Budgets**
2. Clicks **"+ Create Annual Budget"**
3. **Wizard — Step 1: Budget Details**
   - Selects fiscal year (e.g., 2026)
   - Enters total annual amount (€ 36.000,00)
   - Selects distribution method (By Permilage / Equal / Custom)
   - Sets due day of month (e.g., 10th — applies to all 12 monthly charges)
   - Toggles "Apply late-payment penalty" (yes/no — applies to all 12 monthly quotas)
   - Reviews/edits reserve fund percentage (pre-filled from `condominium.reserveFundPercentage`, editable here — this value is snapshotted on the budget at activation)
4. **Wizard — Step 2: Per-unit distribution preview**
   - Table shows each unit's annual share and monthly share based on selected method
   - For "Custom" method, admin enters each unit's annual amount manually
5. **Wizard — Step 3: Review & Save as Draft**
   - Summary of all settings
   - Saves as DRAFT — no charges created yet
6. Admin is redirected to the **Budget Detail Page**
7. Budget sits in DRAFT. Admin can edit it at any time before activation.
8. After the AGM, admin clicks **"Approve & Activate"**
9. System shows confirmation dialog: "This will create 12 ordinary quotas, 12 reserve fund quotas, and [N units × 24] charges. This cannot be undone."
10. Admin confirms → system materializes all quotas and charges in a single transaction → success toast → budget status changes to ACTIVE

### Flow 2: Create an extraordinary fee with flexible installments

1. Admin navigates to **Financial > Fees** and clicks **"+ Create Extraordinary Fee"**
2. **Wizard — Step 1: Fee Details**
   - Description (e.g., "Elevator renovation — approved AGM 03/2026")
   - Total amount (€ 18.000,00)
   - Toggle "Apply late-payment penalty" (per-fee setting)
   - Note: Reserve Fund is NOT an option here — it is auto-managed by the budget
3. **Wizard — Step 2: Distribution**
   - Card-style radio: By Permilage / Equal / Custom
   - Preview table shows each unit's share of total amount
4. **Wizard — Step 3: Installments** (new step)
   - Admin chooses number of installments (1–24)
   - Scheduling option:
     - Option A: "Equal monthly from [start date]" — auto-generates N dates
     - Option B: "Pick specific dates" — admin selects each installment date individually
   - Installments table shows: installment number, due date, amount per installment
   - For unequal amounts (rounding), the difference is applied to the last installment
5. **Wizard — Step 4: Review & Confirm**
   - Summary: total amount, distribution, number of installments, date range
   - Warning: "This will generate [N installments × M units] charges."
   - Admin confirms → charges created → redirected to fee detail page

### Flow 3: Revise an active budget mid-year (retroactive adjustments and/or credits)

1. Admin navigates to **Financial > Budgets**, opens the active budget
2. Clicks **"Revise Budget"**
3. **Revision Wizard — Step 1: Revision Details**
   - New annual amount (e.g., € 39.000,00 — increased by AGM in March)
   - Effective from month (e.g., April 2026 — future months)
   - Reason for revision (free text, mandatory)
4. **Revision Wizard — Step 2: Preview**
   - System calculates and displays:
     - Past months (Jan–Mar): retroactive delta per unit → creates ADJUSTMENT charges (positive delta) or `UnitCreditEntry` (negative delta)
     - Future months (Apr–Dec): pending charges will be deleted and regenerated from new budget amount
   - Warning if any past-month charges are already fully paid (adjustment still applied, flagged clearly)
5. **Revision Wizard — Step 3: Confirm**
   - Admin confirms → system applies changes in a single transaction:
     - Old budget version moves to SUPERSEDED
     - New budget version created as ACTIVE
     - ADJUSTMENT charges (or credits) created for past months
     - Future pending charges deleted and regenerated
   - Success toast: "Budget revised. [X] adjustment charges and [Y] credits created. [Z] future charges regenerated."

### Flow 4: Review collection status

1. Admin navigates to **Financial > Fees** (the unified quota listing)
2. Sees all quotas: ordinary (from budget), reserve fund siblings, extraordinary, penalty quotas, adjustment charges
3. Filters by source (Budget / Extraordinary / Reserve Fund / Penalty / Adjustment)
4. Clicks into a quota to see its Charges Table (per-unit collection status)
5. Can register payments from the charge row action, or navigate to the payment registration flow
6. For extraordinary fees with multiple installments, the fee detail page shows each installment quota and its per-unit charges

---

## Screen layouts

### Annual Budget Listing

- **Route:** `/admin/financial/budgets`
- **PT label:** Orçamentos Anuais / Annual Budgets

```
┌─ PageHeader ─────────────────────────────────────────────────────────┐
│ Annual Budgets              [+ Create Annual Budget]                  │
│ Manage yearly condominium budget and ordinary fee generation          │
└───────────────────────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────────────────────┐
│ [🔍 Search...]   [Year ▾]   [Status ▾]   [↺ Reset]                  │
└───────────────────────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────────────────────┐
│ Year │ Status        │ Version │ Annual Amount  │ Distribution  │ ⋮  │
│──────┼───────────────┼─────────┼────────────────┼───────────────┼────│
│ 2026 │ ● ACTIVE      │ v2      │ € 39.000,00    │ By Permilage  │ ⋮  │
│ 2026 │ ◌ SUPERSEDED  │ v1      │ € 36.000,00    │ By Permilage  │ ⋮  │
│ 2025 │ ● ACTIVE      │ v1      │ € 34.800,00    │ By Permilage  │ ⋮  │
│ 2024 │ ● ACTIVE      │ v1      │ € 33.600,00    │ Equal         │ ⋮  │
├──────────────────────────────────────────────────────────────────────┤
│ Showing 1-4 of 4 budgets                                             │
└───────────────────────────────────────────────────────────────────────┘
```

**Status badges:**
- DRAFT: gray (`--muted`) — budget not yet activated
- ACTIVE: green (`--status-success`) — current active budget
- SUPERSEDED: amber (`--status-warning`) — replaced by a revision

**Row action (⋮):**
- DRAFT: Edit, Activate, Delete
- ACTIVE: View, Revise Budget
- SUPERSEDED: View (read-only)

**Rationale:** Showing all versions per year (including superseded) gives the admin a clear audit trail of budget revisions. SUPERSEDED budgets are never deleted — they are the historical record.

**Empty state:** "No annual budgets yet. Create the first budget for this fiscal year." + "+ Create Annual Budget" button.

---

### Annual Budget Wizard — Create / Edit Draft

- **Route:** `/admin/financial/budgets/new` and `/admin/financial/budgets/[id]/edit`

```
┌─ Step Indicator ─────────────────────────────────────────────────────┐
│  ● Budget Details ── ○ Unit Distribution ── ○ Review & Save Draft    │
└───────────────────────────────────────────────────────────────────────┘

=== STEP 1: Budget Details ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│                                                                       │
│  Fiscal Year *       [2026 ▾]                                         │
│                      ℹ Only one ACTIVE budget per year is allowed.   │
│                                                                       │
│  Annual Amount *     [€ _______________]                              │
│                      Monthly per unit will be calculated in step 2.  │
│                                                                       │
│  Distribution *                                                       │
│  ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐     │
│  │  By Permilage    │ │     Equal        │ │     Custom       │     │
│  │                  │ │                  │ │                  │     │
│  │ Proportional to  │ │ Same monthly     │ │ Manual amount    │     │
│  │ each unit's      │ │ amount for all   │ │ per unit         │     │
│  │ ownership share  │ │ units            │ │ (annual total    │     │
│  │    ✓ Active      │ │                  │ │  must match)     │     │
│  └──────────────────┘ └──────────────────┘ └──────────────────┘     │
│                                                                       │
│  Due Day of Month *  [10 ▾]                                           │
│                      ℹ Charges for each month will be due on the     │
│                        10th. Applies to all 12 monthly quotas.       │
│                                                                       │
│  Reserve Fund %      [10 %]                                           │
│                      ℹ Pre-filled from condo settings (10%).         │
│                        This value will be snapshotted at activation  │
│                        and cannot be changed after.                   │
│                                                                       │
│  Late-Payment Penalty   ○ Enabled   ● Disabled                       │
│                         ℹ Penalty policy (grace period, type,        │
│                           value) is configured in Settings.          │
│                           Applies to all 12 monthly quotas.          │
│                                                                       │
│                                       [Cancel]  [Next →]             │
└───────────────────────────────────────────────────────────────────────┘
```

```
=== STEP 2: Unit Distribution Preview ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│  Distribution: By Permilage   Annual Amount: € 36.000,00             │
│                                                                       │
│  ┌─ Preview Table ──────────────────────────────────────────────┐    │
│  │ Unit │ Owner        │ ‰     │ Annual Share   │ Monthly Share │    │
│  │──────┼──────────────┼───────┼────────────────┼───────────────│    │
│  │ A    │ João Silva   │ 150   │ € 5.400,00     │ € 450,00      │    │
│  │ B    │ Maria Costa  │ 150   │ € 5.400,00     │ € 450,00      │    │
│  │ C    │ Pedro Lda    │ 200   │ € 7.200,00     │ € 600,00      │    │
│  │ D    │ Ana Martins  │ 150   │ € 5.400,00     │ € 450,00      │    │
│  │ ...  │              │       │                │               │    │
│  ├──────────────────────────────┼────────────────┼───────────────│    │
│  │                     Total:  │ € 36.000,00 ✓  │ € 3.000,00 ✓ │    │
│  └──────────────────────────────┴────────────────┴───────────────┘    │
│                                                                       │
│  ℹ 2 inactive units excluded.                                        │
│  ℹ Reserve fund: 10% of each unit's monthly share will be           │
│    auto-generated as a sibling quota per month.                       │
│    Example: Unit A → € 450,00 ordinary + € 45,00 reserve fund/mo    │
│                                                                       │
│  ⚠ € 0,02 rounding adjustment applied to Unit C (largest unit).     │
│                                                                       │
│                                       [← Back]  [Next →]             │
└───────────────────────────────────────────────────────────────────────┘
```

**Custom distribution variant:** When "Custom" is selected, the "Annual Share" column becomes editable inputs. Running total shown. Red warning badge if total doesn't match annual amount. "Monthly Share" column auto-calculates as Annual ÷ 12.

```
=== STEP 3: Review & Save as Draft ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│  Review Budget — Fiscal Year 2026                                     │
│                                                                       │
│  Annual Amount:      € 36.000,00                                      │
│  Monthly Amount:     € 3.000,00                                       │
│  Distribution:       By Permilage                                     │
│  Due Day:            10th of each month                               │
│  Reserve Fund %:     10% (snapshotted at activation)                  │
│  Penalty:            Disabled                                         │
│  Units included:     10 active units (2 inactive excluded)            │
│                                                                       │
│  What will happen at activation:                                      │
│  • 12 ordinary monthly quotas generated (Jan–Dec 2026)               │
│  • 12 reserve fund quotas generated (10% of ordinary, per unit)      │
│  • 240 charges created (10 units × 24 quotas)                        │
│                                                                       │
│  ℹ Budget is saved as DRAFT. No charges are created yet.             │
│    Activate after the AGM to materialize all charges.                 │
│                                                                       │
│                                  [← Back]  [Save as Draft]           │
└───────────────────────────────────────────────────────────────────────┘
```

---

### Annual Budget Detail Page

- **Route:** `/admin/financial/budgets/[id]`

```
┌─ Breadcrumb ─────────────────────────────────────────────────────────┐
│ Financial > Annual Budgets > 2026 Budget v1                           │
└───────────────────────────────────────────────────────────────────────┘

┌─ PageHeader ─────────────────────────────────────────────────────────┐
│ Annual Budget 2026                   [DRAFT]   [Edit Draft]  [⋮]     │
│ By Permilage • Due: 10th • Reserve Fund: 10% • Penalty: Disabled     │
└───────────────────────────────────────────────────────────────────────┘

┌─ KPI Cards ──────────────────────────────────────────────────────────┐
│  Annual Amount      Monthly Amount    Units Included   Reserve Fund % │
│  € 36.000,00        € 3.000,00        10 active        10%            │
└───────────────────────────────────────────────────────────────────────┘

┌─ Activation Card (DRAFT state only) ────────────────────────────────┐
│                                                                       │
│  ⚡ Ready to activate?                                                │
│                                                                       │
│  After the AGM approves the budget, click "Approve & Activate" to    │
│  generate all 12 monthly quotas, 12 reserve fund quotas, and 240     │
│  charges in one step.                                                 │
│                                                                       │
│                              [Approve & Activate]                    │
│                              (primary, full-width button)            │
└───────────────────────────────────────────────────────────────────────┘

┌─ Generated Quotas (DRAFT state) ────────────────────────────────────┐
│  No quotas generated yet.                                             │
│  Activate the budget to materialize all quotas and charges.           │
└───────────────────────────────────────────────────────────────────────┘
```

**After activation — ACTIVE state:**

```
┌─ PageHeader ─────────────────────────────────────────────────────────┐
│ Annual Budget 2026                  [ACTIVE v1]   [Revise Budget]    │
│ By Permilage • Due: 10th • Reserve Fund: 10% • Penalty: Disabled     │
│ Activated: 15/01/2026 by Admin User                                   │
└───────────────────────────────────────────────────────────────────────┘

┌─ KPI Cards ──────────────────────────────────────────────────────────┐
│  Annual Amount      Collected YTD       Outstanding     Reserve Fund  │
│  € 36.000,00        € 7.800,00          € 28.200,00     € 8.450,00   │
│                     22% of annual       78% remaining   ✅ Above min  │
└───────────────────────────────────────────────────────────────────────┘

┌─ Generated Quotas ───────────────────────────────────────────────────┐
│ Month    │ Ordinary Quota    │ Reserve Fund Quota │ Collected  │ ⋮  │
│──────────┼───────────────────┼────────────────────┼────────────┼────│
│ Jan 2026 │ € 3.000,00        │ € 300,00           │ 100%       │ ⋮  │
│ Feb 2026 │ € 3.000,00        │ € 300,00           │ 97%        │ ⋮  │
│ Mar 2026 │ € 3.000,00        │ € 300,00           │ 65%  ████░ │ ⋮  │
│ Apr 2026 │ € 3.000,00        │ € 300,00           │ 0%  (future│ ⋮  │
│ ...      │                   │                    │            │ ⋮  │
│ Dec 2026 │ € 3.000,00        │ € 300,00           │ 0%  (future│ ⋮  │
└───────────────────────────────────────────────────────────────────────┘
```

**Row action (⋮):** View Ordinary Quota, View Reserve Fund Quota

**"Revise Budget" button** (ACTIVE state only): launches the Budget Revision Wizard.

---

### Budget Revision Wizard

- **Route:** `/admin/financial/budgets/[id]/revise`

```
┌─ Step Indicator ─────────────────────────────────────────────────────┐
│  ● Revision Details ── ○ Preview Impact ── ○ Confirm                 │
└───────────────────────────────────────────────────────────────────────┘

=== STEP 1: Revision Details ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│  Revising: Annual Budget 2026 v1 (€ 36.000,00)                       │
│                                                                       │
│  New Annual Amount *    [€ 39.000,00_______]                          │
│                         Current: € 36.000,00  Change: +€ 3.000,00   │
│                                                                       │
│  Effective From *       [April 2026   ▾]                              │
│                         ℹ Months before April will receive            │
│                           retroactive adjustments.                    │
│                                                                       │
│  Reason *               [AGM approved increased maintenance budget_]  │
│                         Required for audit trail.                     │
│                                                                       │
│                                       [Cancel]  [Next →]             │
└───────────────────────────────────────────────────────────────────────┘
```

```
=== STEP 2: Preview Impact ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│  Revision Preview                                                     │
│                                                                       │
│  New annual amount: € 39.000,00 (+€ 3.000,00 vs current)            │
│  Effective from: April 2026                                           │
│                                                                       │
│  ┌─ Retroactive Adjustments (Jan – Mar 2026) ──────────────────┐    │
│  │ 3 past months × delta of +€ 250,00/month = +€ 750,00 total  │    │
│  │                                                               │    │
│  │ Unit │ Owner       │ Delta/Month  │ 3-Month Adj.   │ Action  │    │
│  │──────┼─────────────┼──────────────┼────────────────┼─────────│    │
│  │ A    │ João Silva  │ +€ 37,50     │ +€ 112,50      │ CHARGE  │    │
│  │ B    │ Maria Costa │ +€ 37,50     │ +€ 112,50      │ CHARGE  │    │
│  │ C    │ Pedro Lda   │ +€ 50,00     │ +€ 150,00      │ CHARGE  │    │
│  │ D    │ Ana Martins │ +€ 37,50     │ +€ 112,50      │ CHARGE  │    │
│  │ ...  │             │              │                │         │    │
│  └──────────────────────────────────────────────────────────────┘    │
│                                                                       │
│  ℹ If the delta were negative (budget reduction), the action         │
│    would be "CREDIT" instead — adding a UnitCreditEntry.             │
│                                                                       │
│  ┌─ Future Months (Apr – Dec 2026: 9 months) ──────────────────┐    │
│  │ 9 months will be regenerated at the new monthly rate         │    │
│  │ New monthly rate: € 3.250,00 (was € 3.000,00)               │    │
│  │ Pending charges for Apr–Dec will be deleted and recreated.   │    │
│  └──────────────────────────────────────────────────────────────┘    │
│                                                                       │
│  ⚠ 2 units have already paid Jan–Mar in full. Adjustment charges    │
│    will still be created and remain outstanding for those units.     │
│                                                                       │
│                                       [← Back]  [Next →]             │
└───────────────────────────────────────────────────────────────────────┘
```

```
=== STEP 3: Confirm Revision ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│  Confirm Budget Revision                                              │
│                                                                       │
│  ⚠️ This action cannot be undone.                                    │
│                                                                       │
│  Summary:                                                             │
│  • Budget 2026 v1 will become SUPERSEDED                             │
│  • Budget 2026 v2 will be created as ACTIVE                          │
│  • 10 ADJUSTMENT charges created (1 per unit, cumulative delta)      │
│  • 90 future charges deleted and regenerated (10 units × 9 months)  │
│                                                                       │
│  Reason: "AGM approved increased maintenance budget"                  │
│                                                                       │
│                          [← Back]  [Apply Revision]                  │
└───────────────────────────────────────────────────────────────────────┘
```

**Negative delta variant:** When the new amount is lower than the current budget, the Retroactive Adjustments table shows "CREDIT" in the Action column and uses amber styling. The summary reads "10 UnitCreditEntries created."

---

### Restructured Fee Listing

- **Route:** `/admin/financial/fees`
- **PT label:** Quotas / Fees
- **Note:** This page shows ALL quotas — ordinary, reserve fund, extraordinary (including installments), penalty, adjustment. It is the unified ledger view.

```
┌─ PageHeader ─────────────────────────────────────────────────────────┐
│ Fees                                    [+ Create Extraordinary Fee] │
│ All quotas: ordinary, extraordinary, reserve fund, penalties         │
└───────────────────────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────────────────────┐
│ [🔍 Search...]  [Source ▾]  [Status ▾]  [Year ▾]  [Month ▾]  [↺]   │
│                                                                       │
│ Source options: All / Budget / Extraordinary / Reserve Fund /        │
│                 Penalty / Adjustment                                  │
└───────────────────────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────────────────────┐
│ Description           │ Source      │ Month    │ Total     │ Coll'd  │ Due     │ ⋮│
│───────────────────────┼─────────────┼──────────┼───────────┼─────────┼─────────┼──│
│ Monthly Quota Apr 2026│ Budget      │ Apr 2026 │ €3.000,00 │ ██░ 65% │ 10/04/26│ ⋮│
│ Reserve Fund Apr 2026 │ Reserve Fund│ Apr 2026 │ €  300,00 │ ██░ 65% │ 10/04/26│ ⋮│
│ Monthly Quota Mar 2026│ Budget      │ Mar 2026 │ €3.000,00 │ ████100%│ 10/03/26│ ⋮│
│ Reserve Fund Mar 2026 │ Reserve Fund│ Mar 2026 │ €  300,00 │ ████100%│ 10/03/26│ ⋮│
│ Elevator Reno – 1/3   │ Extraordinary│ Mar 2026│ €6.000,00 │ ██░ 42% │ 15/03/26│ ⋮│
│ Elevator Reno – 2/3   │ Extraordinary│ Apr 2026│ €6.000,00 │ 0%      │ 15/04/26│ ⋮│
│ Elevator Reno – 3/3   │ Extraordinary│ May 2026│ €6.000,00 │ 0%      │ 15/05/26│ ⋮│
│ Budget Adjustment     │ Adjustment  │ —        │ €  750,00 │ ██░ 30% │ 15/04/26│ ⋮│
│ Late penalty – Unit C │ Penalty     │ Mar 2026 │ €   45,00 │ 0%      │ 12/04/26│ ⋮│
├──────────────────────────────────────────────────────────────────────────────────┤
│ Showing 1-20 of 38 quotas            [< 1 2 >]                                   │
└───────────────────────────────────────────────────────────────────────────────────┘
```

**Source badge color coding:**
- Budget: primary navy (`--primary`)
- Reserve Fund: teal/info (`--status-info`)
- Extraordinary: purple (new token `--status-extra`)
- Adjustment: amber (`--status-warning`)
- Penalty: red (`--status-danger`)

**Row action (⋮):** View Details, View Charges (per unit)

**Collection status column:** Mini progress bar + percentage. Color: green (>80%), amber (40–80%), red (<40%), gray (0%, future).

**Rationale for unified listing:** A single list with a "Source" column and filter is simpler than separate pages for each fee type. Admins can quickly see the full financial picture of any month or filter to just extraordinary fees.

---

### Extraordinary Fee Wizard

- **Route:** `/admin/financial/fees/new`

```
┌─ Step Indicator ─────────────────────────────────────────────────────┐
│  ● Fee Details ── ○ Distribution ── ○ Installments ── ○ Review      │
└───────────────────────────────────────────────────────────────────────┘

=== STEP 1: Fee Details ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│                                                                       │
│  Description *    [Elevator renovation — AGM 03/2026___________]     │
│                                                                       │
│  Total Amount *   [€ 18.000,00_____]                                  │
│                                                                       │
│  Late-Payment Penalty   ○ Enabled   ● Disabled                       │
│                         ℹ Grace period and penalty value configured  │
│                           in Settings > Penalty Policy.              │
│                                                                       │
│  ℹ Reserve Fund is managed automatically by the annual budget.       │
│    Extraordinary fees do not generate reserve fund charges.           │
│                                                                       │
│                                       [Cancel]  [Next →]             │
└───────────────────────────────────────────────────────────────────────┘
```

```
=== STEP 2: Distribution ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│                                                                       │
│  Distribution Method *                                                │
│  ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐     │
│  │  By Permilage    │ │     Equal        │ │     Custom       │     │
│  │                  │ │                  │ │                  │     │
│  │ Proportional to  │ │ Same amount      │ │ Manual entry     │     │
│  │ each unit's      │ │ per unit         │ │ per unit         │     │
│  │ ownership share  │ │                  │ │ (total must      │     │
│  │    ✓ Active      │ │                  │ │  match)          │     │
│  └──────────────────┘ └──────────────────┘ └──────────────────┘     │
│                                                                       │
│  ┌─ Total Distribution Preview ──────────────────────────────────┐   │
│  │ Unit │ Owner        │ ‰     │ Total Share    │ Per Installment│   │
│  │──────┼──────────────┼───────┼────────────────┼────────────────│   │
│  │ A    │ João Silva   │ 150   │ € 2.700,00     │ € 900,00      │   │
│  │ B    │ Maria Costa  │ 150   │ € 2.700,00     │ € 900,00      │   │
│  │ C    │ Pedro Lda    │ 200   │ € 3.600,00     │ € 1.200,00    │   │
│  │ D    │ Ana Martins  │ 150   │ € 2.700,00     │ € 900,00      │   │
│  │ ...  │              │       │                │               │   │
│  ├──────────────────────────────┼────────────────┼────────────────│   │
│  │                     Total:  │ € 18.000,00 ✓  │               │   │
│  └──────────────────────────────┴────────────────┴────────────────┘   │
│                                                                       │
│  ℹ "Per Installment" column will update after Step 3.               │
│                                                                       │
│                                       [← Back]  [Next →]             │
└───────────────────────────────────────────────────────────────────────┘
```

```
=== STEP 3: Installments ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│                                                                       │
│  Number of Installments *   [3 ▾]   (1–24)                           │
│                                                                       │
│  Scheduling *                                                         │
│  ┌──────────────────────────────────────┐                            │
│  │ (●) Equal monthly from start date    │                            │
│  │     Start date: [📅 15/03/2026]      │                            │
│  │     → Dates: 15/03, 15/04, 15/05     │                            │
│  └──────────────────────────────────────┘                            │
│  ┌──────────────────────────────────────┐                            │
│  │ (○) Pick specific dates              │                            │
│  │     (shows N date pickers)           │                            │
│  └──────────────────────────────────────┘                            │
│                                                                       │
│  ┌─ Installment Schedule ────────────────────────────────────────┐   │
│  │ #   │ Due Date    │ Amount/Installment │ Notes                │   │
│  │─────┼─────────────┼────────────────────┼──────────────────────│   │
│  │ 1/3 │ 15/03/2026  │ € 6.000,00         │                      │   │
│  │ 2/3 │ 15/04/2026  │ € 6.000,00         │                      │   │
│  │ 3/3 │ 15/05/2026  │ € 6.000,00         │ (last — any rounding)│   │
│  ├─────────────────────┼────────────────────┤                      │   │
│  │ Total               │ € 18.000,00 ✓     │                      │   │
│  └─────────────────────┴────────────────────┴──────────────────────┘   │
│                                                                       │
│  ℹ Each installment becomes its own quota with its own charges      │
│    per unit. Installment description: "Elevator Reno – 1/3".         │
│                                                                       │
│                                       [← Back]  [Next →]             │
└───────────────────────────────────────────────────────────────────────┘
```

```
=== STEP 4: Review & Confirm ===

┌─ Card ───────────────────────────────────────────────────────────────┐
│  Review Extraordinary Fee                                             │
│                                                                       │
│  Description:    Elevator renovation — AGM 03/2026                   │
│  Total Amount:   € 18.000,00                                          │
│  Distribution:   By Permilage                                         │
│  Penalty:        Disabled                                             │
│  Installments:   3 (equal monthly from 15/03/2026)                   │
│                                                                       │
│  Quotas to be created:                                                │
│  • Elevator Reno – 1/3  — due 15/03/2026 — € 6.000,00              │
│  • Elevator Reno – 2/3  — due 15/04/2026 — € 6.000,00              │
│  • Elevator Reno – 3/3  — due 15/05/2026 — € 6.000,00              │
│                                                                       │
│  ⚠️ This will generate 30 charges (10 units × 3 installments).      │
│     This action cannot be undone for charges that have been paid.    │
│                                                                       │
│                          [← Back]  [Create Extraordinary Fee]        │
└───────────────────────────────────────────────────────────────────────┘
```

---

### Fee Detail Page

- **Route:** `/admin/financial/fees/[id]`

```
┌─ Breadcrumb ─────────────────────────────────────────────────────────┐
│ Financial > Fees > Monthly Quota — April 2026                         │
└───────────────────────────────────────────────────────────────────────┘

┌─ PageHeader ─────────────────────────────────────────────────────────┐
│ Monthly Quota — April 2026              [Budget]  [Edit] [⋮]         │
│ Ordinary • By Permilage • Due: 10/04/2026 • Budget 2026 v1           │
└───────────────────────────────────────────────────────────────────────┘

┌─ Collection Progress ────────────────────────────────────────────────┐
│ ████████████████████░░░░░░░░░░  € 1.950,00 / € 3.000,00             │
│ 65% collected  •  3 paid  •  5 pending  •  2 overdue                 │
└───────────────────────────────────────────────────────────────────────┘

┌─ Charges Table ──────────────────────────────────────────────────────┐
│ Unit │ Owner        │ Due        │ Paid      │ Kind     │ Status  │ ⋮│
│──────┼──────────────┼────────────┼───────────┼──────────┼─────────┼──│
│ A    │ João Silva   │ € 450,00   │ € 450,00  │ Ordinary │ ● PAID  │ ⋮│
│ B    │ Maria Costa  │ € 450,00   │ € 225,00  │ Ordinary │● PARTIAL│ ⋮│
│ C    │ Pedro Lda    │ € 600,00   │ € 0,00    │ Ordinary │● OVERDUE│ ⋮│
│ D    │ Ana Martins  │ € 450,00   │ € 0,00    │ Ordinary │● PENDING│ ⋮│
└───────────────────────────────────────────────────────────────────────┘

┌─ Penalty Charges Section ────────────────────────────────────────────┐
│  Late-payment penalties spawned from this quota                       │
│                                                                       │
│ Unit │ Owner      │ Penalty Created │ Penalty Amount │ Status   │ ⋮ │
│──────┼────────────┼─────────────────┼────────────────┼──────────┼── │
│ C    │ Pedro Lda  │ 12/04/2026      │ € 30,00        │● PENDING │ ⋮ │
│                                                                       │
│  ℹ Penalty charges are created once per overdue quota                │
│    (grace period: 5 days, type: FLAT, value: € 30,00).               │
└───────────────────────────────────────────────────────────────────────┘

┌─ Adjustment Charges Section (shown only if adjustments exist) ───────┐
│  Budget revision adjustments for this period                          │
│                                                                       │
│ Unit │ Owner       │ Adjustment Date │ Amount    │ Budget Ver │ Status│
│──────┼─────────────┼─────────────────┼───────────┼────────────┼──────│
│ A    │ João Silva  │ 15/04/2026      │ +€ 37,50  │ v1 → v2   │● PEND│
│ ...  │             │                 │           │            │      │
└───────────────────────────────────────────────────────────────────────┘
```

**Row action (⋮) for Charges:** "Register Payment", "View Payment Details" (if paid), "View Unit"

**Row action (⋮) for Penalty Charges:** "View Details"

**Empty state for Penalty Section:** "No penalty charges for this quota." (only shown if penalty is enabled on the parent fee/budget).

---

### Reserve Fund Panel

Appears as a section on the Financial Dashboard (Epic 6) and on the Reserve Fund report:

```
┌─ Reserve Fund ───────────────────────────────────────────────────────┐
│                                                                       │
│  Current Balance             Minimum Required                         │
│  € 8.450,00                 € 3.600,00                               │
│  ✅ Above minimum                                                      │
│                                                                       │
│  Monthly Contribution: € 300,00                                       │
│  (auto-generated from Annual Budget 2026 v2 at 10%)                  │
│                                                                       │
│  ℹ Reserve fund is auto-generated from each monthly ordinary quota   │
│    at 10% (configured in Annual Budget 2026 v2, snapshotted at       │
│    activation on 15/01/2026).                                         │
│                                                                       │
│  [Chart: 12-month evolution — line chart]                             │
│                                                                       │
│  Year-to-Date Contributions: € 900,00 (3 months × € 300,00)         │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

**States:**
- Above minimum: green checkmark icon, balance in green
- Below minimum: amber warning icon, balance in amber, helper text: "Below recommended minimum. Review reserve fund contributions."
- No active budget: show "Reserve fund contributions will begin when the annual budget is activated."

**Rationale:** Making the reserve fund source explicit ("auto-generated from Annual Budget 2026 v2 at 10%") removes the ambiguity of the old model where admins had to manually create a Reserve Fund fee type. The panel now explains where the money comes from.

---

### Unit Detail Page — Credit Section

Appears as a new tab or section on `/admin/units/[id]`:

```
┌─ Unit Detail: Unit A — João Silva ───────────────────────────────────┐
│  [Overview] [Charges] [Payments] [Credits] [Documents]               │
└───────────────────────────────────────────────────────────────────────┘

=== Credits Tab ===

┌─ Credit Balance ─────────────────────────────────────────────────────┐
│                                                                       │
│  Current Credit Balance                                               │
│  € 112,50                                                             │
│                                                                       │
│  ℹ Credits are automatically applied to the unit's next outstanding  │
│    charge (FIFO order). Method shown on receipt: CREDIT.              │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘

┌─ Credit History ─────────────────────────────────────────────────────┐
│  [▼ Credit History (3 entries)]                                       │
│                                                                       │
│  Date       │ Amount     │ Source                    │ Related Budget│
│─────────────┼────────────┼───────────────────────────┼───────────────│
│ 15/04/2026  │ +€ 112,50  │ Budget revision (v1→v2)   │ 2026 v2       │
│ 10/02/2026  │ -€ 45,00   │ Auto-applied to Jan quota │ 2026 v1       │
│ 10/01/2026  │ +€ 45,00   │ Budget revision (v0→v1)   │ 2026 v1       │
├─────────────────────────────────────────────────────────────────────  │
│ Net Balance: € 112,50                                                 │
└───────────────────────────────────────────────────────────────────────┘
```

**States:**
- Zero balance: "No credit balance. Credits appear here when a budget revision reduces this unit's fee obligation." (muted, no table)
- Credits applied: negative entries in the history show when credits were consumed against charges

**Credit History expandable:** Collapsed by default to avoid visual clutter. Expands inline (no modal). The collapsed state shows the current balance — this is sufficient for a quick check.

---

### Condominium Settings — Penalty Policy

Appears as a section within **Settings > Financial** (or a new sub-page):

- **Route:** `/admin/settings/financial` (new section within existing settings)

```
┌─ Settings: Financial ────────────────────────────────────────────────┐
│                                                                       │
│  ┌─ Section: Reserve Fund ─────────────────────────────────────┐    │
│  │  Default Reserve Fund %   [10 %]                             │    │
│  │  ℹ This is the default for new annual budgets. Each budget  │    │
│  │    may override this value at the time of creation. Once    │    │
│  │    activated, the budget's snapshotted % is immutable.       │    │
│  └──────────────────────────────────────────────────────────────┘    │
│                                                                       │
│  ┌─ Section: Late-Payment Penalty Policy ──────────────────────┐    │
│  │                                                               │    │
│  │  Grace Period (days) *   [5 ___]                              │    │
│  │  ℹ Number of days after the due date before a penalty        │    │
│  │    charge is created. A daily cron evaluates overdue         │    │
│  │    charges.                                                   │    │
│  │                                                               │    │
│  │  Penalty Type *                                               │    │
│  │  (●) Percentage of outstanding amount                         │    │
│  │  (○) Flat amount per overdue charge                           │    │
│  │                                                               │    │
│  │  Penalty Value *         [2 %]    (or [€ 30,00] if flat)     │    │
│  │                                                               │    │
│  │  ℹ Default penalty applied to charges belonging to fees      │    │
│  │    that have "Apply late-payment penalty" enabled. Each      │    │
│  │    annual budget and each extraordinary fee can opt in       │    │
│  │    or out individually.                                       │    │
│  │                                                               │    │
│  │  ℹ Penalty charges are created ONCE per overdue charge       │    │
│  │    (no compounding, no recurring accrual). Penalty due       │    │
│  │    date = date of creation.                                   │    │
│  │                                                               │    │
│  │                                     [Save Penalty Policy]    │    │
│  └──────────────────────────────────────────────────────────────┘    │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

**Validation:**
- Grace period: integer, min 0, max 60
- Penalty type: required radio
- Penalty value: > 0. If percentage: max 100. If flat: > 0 with currency format.

**States:**
- Unsaved changes: form fields show border highlight, "Save Penalty Policy" button enabled
- Saved: success toast "Penalty policy updated." Button returns to disabled/default state.

---

## Design tokens / references

All existing Epic 1 tokens are reused unchanged. The following additions are required:

| Token | HSL Value | Hex (approx) | Usage |
|---|---|---|---|
| `--status-extra` | `262 83% 58%` | `#7C3AED` | Extraordinary fee source badge |
| `--status-extra-foreground` | `210 40% 98%` | `#F8FAFC` | Text on extraordinary badges |

**New component variants / extensions:**

| Component | Change |
|---|---|
| **StatusBadge** | Add new variants: `budget` (navy), `reserve-fund` (info/teal), `extraordinary` (purple `--status-extra`), `adjustment` (amber), `penalty` (red), `draft` (gray), `active` (green), `superseded` (amber) |
| **Wizard step indicator** | Reuse existing pattern from previous spec. 4-step variant needed for Extraordinary Fee wizard. |
| **DataTable** | No changes needed — Source column uses StatusBadge variants. |
| **KPICard** | No changes. |

**Budget revision preview table:** Uses amber background (`--status-warning` at 10% opacity) for the retroactive adjustments section, and blue background (`--status-info` at 10% opacity) for the future months section — to visually differentiate the two halves of the impact.

---

## Accessibility notes

### Annual Budget Wizard step indicator (3 steps)
- Each step circle has `aria-label="Step N of 3: [Step Name]"`.
- Current step: `aria-current="step"`.
- Completed steps: icon changes to checkmark with `aria-label="Step N of 3: [Step Name] — completed"`.
- Keyboard: steps are not directly navigable (use Back/Next buttons). Tab order: step indicator (read-only landmark) → form content → Back → Next.

### Extraordinary Fee Wizard step indicator (4 steps)
- Same pattern as above but with 4 steps.
- Step 3 "Installments" is not skippable — it is always shown (minimum 1 installment).

### Installments table (Step 3)
- Proper `<table>` with `<thead>` and `<th scope="col">`.
- Date pickers in "Pick specific dates" mode: labeled "Due date for installment [N]" via `aria-label`.
- Row for last installment includes `aria-describedby` pointing to the rounding note.
- Total row has `role="rowgroup"` and bold styling with `aria-label="Total amount: € 18.000,00"`.

### Budget revision preview (Step 2 of Revision Wizard)
- Two sections (retroactive / future) wrapped in `<section>` elements with descriptive `aria-label`.
- CHARGE / CREDIT labels in the Action column are not color-only: CHARGE uses an up-arrow icon, CREDIT uses a down-arrow icon, each with `aria-label`.
- Warning about already-paid units: uses `role="alert"` for screen readers.

### Credit balance display (Unit Detail — Credits tab)
- Balance figure has `aria-label="Current credit balance: € 112,50"`.
- Credit History toggle button: `aria-expanded="false/true"` with `aria-controls` pointing to the history table ID.
- History table: standard table accessibility (scope, headers).
- Negative entries (credits applied to charges) use `aria-label="Credit applied: − € 45,00"`.

### Penalty policy settings
- Radio group for penalty type: wrapped in `<fieldset>` with `<legend>Penalty Type</legend>`.
- Penalty value input: `aria-describedby` pointing to the helper text explaining percentage vs flat meaning.
- Grace period: `inputmode="numeric"`, `min="0"`, `max="60"`.

### General
- All wizard "Next" buttons disabled until required fields in the current step are valid. `aria-disabled="true"` when disabled, with tooltip explaining what is missing.
- Confirmation dialogs for destructive/irreversible actions (Activate Budget, Apply Revision) use `role="alertdialog"` with focus trapped inside.

---

## Open questions

1. **Mid-year budget activation:** If admin creates a 2026 budget in March 2026 (i.e., 3 months have already passed), should the system still generate quotas for January–March? Or only from the current month forward? Recommendation: Generate all 12 months regardless — admins may need historical records, and retroactive quotas can be marked as already due. Flag for Tech Lead PM.

2. **Multiple DRAFT budgets per year:** Should the system allow more than one DRAFT budget per year (e.g., a "version A" and "version B" for AGM discussion)? The current spec implies only one per year. Recommendation: Allow multiple DRAFTs but enforce "only one ACTIVE per year" constraint. Flag for Tech Lead PM.

3. **Penalty charge — what happens if the original charge is paid after the penalty is created?** The original charge moves to PAID. Does the penalty charge remain outstanding? Recommendation: Yes — the penalty remains as a separate outstanding charge. The admin can optionally waive it (future feature). Flag for Tech Lead PM.

4. **Credit auto-apply timing:** Are credits applied immediately when a new charge is created (e.g., at budget activation), or only when a payment is registered? Recommendation: Apply at payment registration time (FIFO), not at charge creation time — to avoid confusion about charges appearing pre-paid without a visible payment event. Flag for Tech Lead PM.

5. **Adjustment charges due date:** The current spec shows the revision date as the due date for adjustment charges. Should the admin be able to set a custom due date for adjustments? Recommendation: Yes — provide a "Due date for adjustments" field in Revision Step 1. Default to 30 days from revision date. Flag for Tech Lead PM.

6. **Extraordinary fee installment amount flexibility:** Can installments have different amounts (e.g., installment 1 = € 10.000, installment 2 = € 5.000, installment 3 = € 3.000)? Or are they always equal? Current spec: equal amounts with rounding on last. Recommendation: Support custom amounts per installment in a future version. V1: equal amounts only. Flag for Tech Lead PM.

7. **SUPERSEDED budget display:** Should superseded budget quotas still appear in the fee listing? They are historical records. Recommendation: Yes, shown with the "Adjustment" or "Budget (superseded)" source badge, filterable. Flag for Tech Lead PM.

8. **Owner portal visibility of adjustment charges and credits:** The owner portal (Epic 10) needs to show adjustments and credits clearly. Are adjustment charges shown as a separate line item, or merged with the monthly quota? Recommendation: Separate line item with "Budget revision" label. Flag for Tech Lead PM and Epic 10 designer.

---

## Impact on other epics

### Epic 6 — Financial Dashboard & Reports

- **Reserve Fund panel:** Must display the source of contributions ("auto-generated at X% from Budget YYYY vN"). The configurable `reserveFundPercentage` is now per-budget-snapshot, not a single condo-level setting. Reports must handle multiple budget versions within a year.
- **KPI cards:** Add charge kind breakdowns. "Collected" KPI should distinguish ordinary vs extraordinary vs adjustment income. A new "Outstanding Credits" KPI card may be needed on the balance sheet.
- **Balance sheet:** Must reflect the new charge kinds: BUDGET (ordinary), RESERVE_FUND, EXTRAORDINARY, ADJUSTMENT, PENALTY. Credits (UnitCreditEntry) appear as a liability or offset on the balance sheet — clarify with Tech Lead PM which accounting treatment applies.
- **Charge kind filter:** All financial reports should support filtering by charge kind.

### Epic 7 — Email System

- **Payment receipts:** The receipt PDF and email body must break down charges by kind (ordinary quota, reserve fund, extraordinary, adjustment, penalty). The "Descrição" line on receipts must include the charge kind label.
- **Overdue reminders:** Reminder emails must include penalty information if the fee has penalty enabled: "A late-payment penalty of [type/value] will apply after [grace period] days past the due date."
- **NEW email type — "Budget revision notification":** Sent to all unit owners when admin revises an active budget. Content: new annual amount, effective date, retroactive adjustment amount (or credit) for this owner's unit, new monthly amount going forward. Must be bilingual (PT/EN).
- **NEW email type — "Credit applied":** Sent to a unit owner when a credit auto-pays a charge during payment registration. Content: credit amount applied, charge it was applied to, remaining credit balance. Must be bilingual.

### Epic 10 — Owner Portal

- **Personal dashboard KPI:** Add a "Credit Balance" KPI card (with green badge if > 0, hidden if 0). Owners should see at a glance if they have a credit.
- **Outstanding charges list:** Each charge must show its kind (Ordinary / Extraordinary / Reserve Fund / Adjustment / Penalty) so owners understand what they owe and why. Penalty charges must be clearly labeled "Late-payment fee" with the original overdue charge referenced.
- **Payment history:** The payment history table must include the charge kind column and, for credit-applied payments, show "Method: Credit" with a tooltip explaining what a credit is.
- **Budget revision impact:** When a budget revision creates an adjustment charge or credit for the owner, a banner or notification should appear on their dashboard: "Your monthly fee has changed to € X,XX effective [month]. [View details]".

---

*End of design spec. This document supersedes the previous Epic 3 spec dated 2026-03-22.*
