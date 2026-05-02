# Manual Test Script — Epics 4.1, 4.2, 5 & 6

> **Date:** 2026-05-01  
> **Tester:** ___________________  
> **Environment:** ___________________  
> **App URL:** ___________________

---

## Scope

This script covers the behavioural changes introduced in:

- **Epic 4.1** — Backend financial model: Annual Budget, Credit Ledger, Daily Financial Sweep
- **Epic 4.2** — UI: Budget management, Fee listing, Extraordinary fees, Mid-year revision
- **Epic 5** — Expense Management: CRUD for condominium expenses, file attachments, KPI dashboard
- **Epic 6** — Financial Dashboard & Reports: Admin dashboard with KPIs and charts, Balance Sheet, Payment List and Expense List reports with PDF/CSV export

Pre-existing Epic 4 features (payment registration, receipts, PDF, email) are out of scope here — see separate tests.

---

## Prerequisites

- [ ] App is running with seeded data (`npm run db:seed` or equivalent)
- [ ] At least one condominium with 3+ active units and owners
- [ ] No active budget exists yet for the test fiscal year (or use a fresh year)
- [ ] Admin user is logged in
- [ ] File system / storage is accessible (for attachment upload tests)

---

## Section 1 — Annual Budget: Creation (Draft)

### TC-1.1 — Create a new budget draft

**Route:** `/financial/budgets/new`

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Financial > Budgets | Budgets listing page loads, "No budgets" state or existing list shown | |
| 2 | Click **"+ New Budget"** | Budget wizard opens at Step 1 (Details) | |
| 3 | Set Fiscal Year to next available year | Year field accepts value | |
| 4 | Set Ordinary Annual Amount to `12000` | Amount field accepts value | |
| 5 | Set Distribution Method to **By Permilage** | Dropdown selects correctly | |
| 6 | Set Installments to `12` | Installments field accepts value | |
| 7 | Set Due Day of Month to `5` | Field accepts 1–28 | |
| 8 | Enable **Penalty** toggle | Toggle activates | |
| 9 | Set Reserve Fund Percentage to `5` | Field accepts value | |
| 10 | Click **Next** | Wizard advances to Step 2 (Distribution Preview) | |
| 11 | Verify distribution table shows one row per active unit | Each unit shows annual share, monthly share, RF monthly | |
| 12 | Verify totals in the table footer add up to annual amount | Footer row displays correct totals | |
| 13 | Click **Next** | Wizard advances to Step 3 (Review) | |
| 14 | Verify review summary matches entered values | All fields reflected correctly | |
| 15 | Click **Save Draft** | Redirected to budget detail page; status badge shows **DRAFT** | |

### TC-1.2 — Edit an existing draft

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | From budget detail page, click **Edit** | Budget wizard opens pre-filled with existing values | |
| 2 | Change Ordinary Annual Amount to `14400` | Field updates | |
| 3 | Complete wizard and save | Detail page reflects new amount; budget is still **DRAFT** | |

### TC-1.3 — Validation: duplicate active budget

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Activate a budget (see TC-2.1 first) | Budget is ACTIVE | |
| 2 | Try to create another draft for the same fiscal year and activate it | Activation should either be blocked OR supersede the previous — no two ACTIVE budgets for same year allowed | |

---

## Section 2 — Annual Budget: Activation

### TC-2.1 — Activate a draft budget

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open a DRAFT budget detail page | Activate button is visible | |
| 2 | Click **Activate** | Confirmation dialog appears showing: fiscal year, amount, installments, quotas that will be generated | |
| 3 | Confirm activation | Status changes to **ACTIVE** | |
| 4 | Navigate to Financial > Fees | Quotas/fees have been generated for each remaining month of the year | |
| 5 | Verify both ORDINARY and RESERVE_FUND quotas exist for each month | Two quota types per month visible when filter includes Reserve Fund | |
| 6 | Verify charges exist on each quota — one per active unit | Open a quota/fee detail and check charge table | |
| 7 | Verify charge amounts match the per-unit distribution from the wizard | Amount per unit consistent with distribution preview | |

### TC-2.2 — Cannot activate a non-DRAFT budget

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open an ACTIVE budget detail page | Activate button is not shown (or disabled) | |

### TC-2.3 — Delete a draft

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open a DRAFT budget detail page | Delete button is visible | |
| 2 | Click **Delete** and confirm | Budget is removed; redirected to budget list | |

---

## Section 3 — Annual Budget: Listing & Filters

### TC-3.1 — Budget listing page

**Route:** `/financial/budgets`

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Financial > Budgets | List shows all budgets with columns: Fiscal Year, Version, Status, Annual Amount, Installments, Penalty | |
| 2 | Verify status badges render correctly | DRAFT = neutral, ACTIVE = green/success, SUPERSEDED = muted | |
| 3 | Click a year pill filter (if multiple years exist) | List filters to selected year | |
| 4 | Click a budget row | Navigates to budget detail page | |

---

## Section 4 — Fee Listing: Kind Filter & Reserve Fund

### TC-4.1 — Default fee list hides Reserve Fund / Penalty / Adjustment

**Route:** `/financial/fees`

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Financial > Fees | Fees listed; by default Reserve Fund, Penalty, Adjustment fees are hidden | |
| 2 | Verify kind badges are shown for visible fees | Each row has a kind badge (BUDGET, EXTRAORDINARY) | |
| 3 | Click the **Reserve Fund** filter pill | Reserve Fund quotas now appear in the list | |
| 4 | Click the **All** filter pill | All kinds including Penalty and Adjustment appear | |
| 5 | Click the **Budget** filter pill | Only ordinary budget fees are shown | |

### TC-4.2 — Year filter on fee listing

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | From the fee list, use the year filter to select a specific year | List updates to show only fees for that year | |
| 2 | Switch back to all years | Full list returns | |

---

## Section 5 — Fee Detail: Kind Column, Penalty & Adjustment Sections

### TC-5.1 — Charge kind column in fee detail

**Route:** `/financial/fees/[id]`

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open any fee detail page | Charges table shows a **Kind** column | |
| 2 | Verify kind badges: BUDGET charges show neutral badge, PENALTY shows destructive (red), ADJUSTMENT shows outline | Badge variants match design | |

### TC-5.2 — Penalty charges section

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open a fee detail for a quota where penalties have been generated (may require overdue charges) | **Penalty Charges** card is visible below the main charges table | |
| 2 | If no penalties: verify empty state message is shown | Empty state text displayed inside the Penalty Charges card | |
| 3 | If penalties exist: verify table columns — Unit, Owner, Parent Charge, Amount, Created At, Status | All columns present | |

### TC-5.3 — Adjustment charges section

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | After completing a mid-year budget revision (see Section 7), open a fee detail for a past-month quota | **Adjustment Charges** card is visible | |
| 2 | Verify table shows unit, amount, reason | Table data consistent with revision delta | |

---

## Section 6 — Extraordinary Fee Wizard

### TC-6.1 — Create an extraordinary fee

**Route:** `/financial/fees/extraordinary/new`

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Financial > Fees, click **+ Extraordinary Fee** (or equivalent entry point) | Extraordinary fee wizard opens at Step 1 (Details) | |
| 2 | Enter: Description = "Elevator repair", Total Amount = `3600`, Period Start and End | Fields accept values | |
| 3 | Enable/disable Penalty toggle | Toggle works | |
| 4 | Click Next | Wizard advances to Step 2 (Distribution) | |
| 5 | Select distribution method (By Permilage / Equal) | Method selected | |
| 6 | Click Next | Wizard advances to Step 3 (Installments) | |
| 7 | Set Number of Installments to `3` | 3 installment rows appear | |
| 8 | Set First Installment Date | Remaining dates auto-calculate as +1 month each | |
| 9 | Verify total across installments equals `3600` | Last installment absorbs rounding difference if any | |
| 10 | Click Next | Wizard advances to Step 4 (Review) | |
| 11 | Verify all details shown correctly | Description, amount, distribution, installments all shown | |
| 12 | Click **Create** | Redirected to fee listing or fee detail; extraordinary fee appears with EXTRAORDINARY kind badge | |
| 13 | Navigate to Financial > Fees > filter by EXTRAORDINARY | New fee visible | |

### TC-6.2 — Extraordinary fee charges on units

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open a unit detail page for a unit that was active during the extraordinary fee period | Outstanding charges section (or charges tab) shows the extraordinary charge | |
| 2 | Register a payment against the extraordinary charge | Payment recorded, charge status updates to PAID/PARTIAL | |

---

## Section 7 — Mid-Year Budget Revision Wizard

### TC-7.1 — Initiate a revision from an active budget

**Route:** `/financial/budgets/[id]/revise`

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open an ACTIVE budget detail page | **Revise Budget** button is visible | |
| 2 | Click **Revise Budget** | Revision wizard opens at Step 1 (Details); shows current annual amount | |
| 3 | Change New Ordinary Annual Amount to a higher value, e.g. `15600` | Field accepts new value | |
| 4 | Set Effective From Month to a future month (e.g. next month) | Month picker works | |
| 5 | Enter Reason text | Reason field accepts text | |
| 6 | Click **Next** | Wizard advances to Step 2 (Preview) | |
| 7 | Verify preview shows: new monthly amount, effective months, delta vs old amount | Preview calculations are correct | |
| 8 | Click **Next** | Wizard advances to Step 3 (Confirm) | |
| 9 | Review the confirmation step — shows what will change | Summary reflects revision data | |
| 10 | Click **Confirm Revision** | Redirected to budget detail page | |

### TC-7.2 — Post-revision budget state

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Check budget detail page after revision | Old budget is now **SUPERSEDED**; new budget is **ACTIVE** with version incremented | |
| 2 | Navigate to Financial > Budgets | Both versions are visible; new one is ACTIVE | |
| 3 | Check the version history panel on the new budget detail | Shows previous version(s) with links | |

### TC-7.3 — Post-revision quotas and adjustment charges

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Financial > Fees, filter to ADJUSTMENT kind | Adjustment charges exist for past months where delta applies | |
| 2 | Open a fee detail for a month within the revision range | Adjustment Charges section shows per-unit deltas | |
| 3 | Verify new quotas generated for months from effective date onward use the new amount | Future month fees show higher amounts matching new budget | |

---

## Section 8 — Unit Credit Balance & History

### TC-8.1 — Credit balance visible on unit detail

**Route:** `/units/[id]`

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to a unit detail page | Credit Balance KPI card or section is visible | |
| 2 | If no credit exists: balance shows €0.00 | Zero balance displayed | |
| 3 | Register an overpayment for this unit (amount > outstanding) | Overpayment creates a credit entry | |
| 4 | Return to unit detail page | Credit balance reflects the overpayment amount | |

### TC-8.2 — Credit history

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | On a unit with credit entries, scroll to credit history section | Table/list of credit entries is shown | |
| 2 | Verify columns: Date, Amount, Source (BUDGET_REVISION / MANUAL), Notes | All columns present | |
| 3 | After a budget revision generates adjustment credits, verify BUDGET_REVISION entries appear | Source = BUDGET_REVISION displayed | |

### TC-8.3 — Credit auto-apply on next payment

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Ensure a unit has a positive credit balance | Credit > €0.00 | |
| 2 | Register a new payment for that unit with an outstanding charge | Payment form may indicate credit available | |
| 3 | After payment, verify credit was automatically applied to reduce the outstanding | Charge balance reduced by credit amount; credit balance decremented | |

---

## Section 9 — Reserve Fund Panel

### TC-9.1 — Reserve fund section in budget detail

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open an ACTIVE budget detail page | Reserve Fund section/panel is visible | |
| 2 | Verify it shows: RF percentage, monthly RF amount per unit (or total), YTD collected | Data displayed and non-zero for active budgets | |
| 3 | Change RF percentage in a new budget draft and activate | RF quota amounts reflect the new percentage | |

### TC-9.2 — RF percentage sourced from active budget (not hardcoded)

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Create two budgets with different RF percentages (e.g. 5% and 10%) and activate one | Active budget RF % is used for charge calculations | |
| 2 | Verify RF charges on the fee listing match the active budget's percentage | RF charge amounts consistent with active budget | |

---

## Section 10 — Daily Financial Sweep (Cron)

> These tests verify that the background sweep (which replaced the old quota generation cron) works correctly. They may require triggering the cron manually or waiting for it to run.

### TC-10.1 — Overdue charges flagged by sweep

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Ensure at least one charge has a past due date and is still PENDING | Charge status = PENDING | |
| 2 | Trigger the daily financial sweep (call the cron endpoint or wait for scheduled run) | After sweep, overdue charges status changes to OVERDUE | |
| 3 | Check the fee detail for the affected quota | Charge status = OVERDUE | |

### TC-10.2 — Penalty charges created by sweep (if penalty enabled)

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Ensure the active budget has **Penalty Enabled** = true | Budget setting confirmed | |
| 2 | Ensure at least one charge is OVERDUE | Charge status = OVERDUE | |
| 3 | Trigger the daily financial sweep | Penalty charges created for OVERDUE charges | |
| 4 | Open fee detail for the affected quota | Penalty Charges section shows new entries | |

---

## Section 11 — Expense Listing (Epic 5)

**Route:** `/financial/expenses`

### TC-11.1 — Listing page structure and KPI cards

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Financial > Expenses | Page loads; KPI cards are visible | |
| 2 | Verify **This Month** KPI shows total expenses for the current calendar month | Amount and count correct | |
| 3 | Verify **This Year** KPI shows cumulative expenses for the current calendar year | Amount and count correct | |
| 4 | Verify **Top Category** KPI shows the category with the highest spend and its percentage | Category name, icon, and percentage visible | |
| 5 | With no expenses yet: verify empty state is shown ("Add your first expense…") | Empty state renders with icon and description | |

### TC-11.2 — Expense table columns and category badges

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | With at least one expense present, verify table columns: Date, Category, Description, Amount, 📎 (attachment count), row actions (⋮) | All columns visible | |
| 2 | Verify category badges show the correct icon and color per category | Maintenance = wrench/amber, Cleaning = sparkles/blue, Insurance = shield/navy, Elevator = arrows/gray, Utilities = zap/amber, Administration = briefcase/navy, Other = dots/gray | |
| 3 | Verify attachment count column shows `—` for expenses with no attachments and the count for those with attachments | Correct display in each case | |
| 4 | Click a table row | Navigates to expense detail page | |

### TC-11.3 — Search filter

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Type part of an expense description in the search box | Table updates (debounced ~350ms) to show only matching expenses | |
| 2 | Clear the search box | Full list returns | |
| 3 | Search for a term that matches no expenses | "No results found" empty state shown | |

### TC-11.4 — Category filter

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open the **Category** dropdown filter and select **Maintenance** | List shows only Maintenance expenses | |
| 2 | Change to **Cleaning** | List updates to show only Cleaning expenses | |
| 3 | Select **All categories** | Full list returns | |

### TC-11.5 — Supplier filter

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open the **Supplier** dropdown filter | Only suppliers that exist in the database are listed | |
| 2 | Select a specific supplier | List filters to that supplier only | |
| 3 | Select **All suppliers** | Full list returns | |

### TC-11.6 — Pagination

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | With more than 20 expenses, verify pagination controls appear | "Showing X–Y of N" label and Previous/Next buttons visible | |
| 2 | Click **Next** | Page advances; row offset updates | |
| 3 | Click **Previous** | Page decrements | |
| 4 | On the first page, Previous button is disabled | Button disabled | |
| 5 | On the last page, Next button is disabled | Button disabled | |

### TC-11.7 — Row action menu from listing

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Click the **⋮** menu on any expense row | Dropdown shows: View Details, Edit, Delete | |
| 2 | Click **View Details** | Navigates to expense detail page | |
| 3 | Click **Edit** | Navigates to expense edit form | |
| 4 | Click **Delete** | Confirmation dialog opens | |
| 5 | Confirm deletion | Expense removed from list; page refreshes | |
| 6 | Dismiss dialog without confirming | Expense remains in list | |

---

## Section 12 — Create Expense (Epic 5)

**Route:** `/financial/expenses/new`

### TC-12.1 — Navigate to create form

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | From the Expenses listing, click **+ Add Expense** | Form page opens with title "Add Expense" | |

### TC-12.2 — Required field validation

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Submit the form without filling any field | Inline errors shown: Category required, Description required, Amount required, Date required | |
| 2 | Enter a description with only 2 characters | Error: "Description must be at least 3 characters" | |
| 3 | Enter Amount = `0` or negative value | Error: "Amount must be a positive number" | |
| 4 | Set Date to tomorrow (future date) | Error: "Date cannot be in the future" | |

### TC-12.3 — Successful expense creation (no attachments)

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Select Category = **Maintenance** | Dropdown updates | |
| 2 | Enter Description = "Plumbing repair in common area" | Field accepts text | |
| 3 | Enter Amount = `350` | Field accepts value | |
| 4 | Set Date to today | Date field set | |
| 5 | Leave Supplier and Invoice Number empty | Optional fields empty | |
| 6 | Click **Save Expense** | Redirected to expense listing; new expense visible at the top | |
| 7 | Verify the expense row shows: today's date, Maintenance badge, description, €350,00 | All values correct | |

### TC-12.4 — Optional fields (Supplier, Invoice Number)

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Create an expense with Supplier = "ABC Plumbing" and Invoice Number = "INV-2026-001" | Form accepts both values | |
| 2 | Open the expense detail page | Supplier and Invoice Number fields display the entered values | |

### TC-12.5 — Attachment upload via file picker

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | In the Attachments section, click the drop zone | System file picker opens | |
| 2 | Select a valid JPG or PNG image (< 10MB) | Thumbnail preview appears below the drop zone | |
| 3 | Select a valid PDF file | PDF icon with filename appears | |
| 4 | Verify the remove (✕) button is present on each file | Button visible on each file card | |
| 5 | Click ✕ on the JPG | File removed from pending list | |
| 6 | Save the expense | Redirected to listing; attachment count shows `1` (the PDF) | |

### TC-12.6 — Attachment upload via drag & drop

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Drag a valid image file over the drop zone | Drop zone border highlights (blue/primary color) | |
| 2 | Release the file | File added to pending list with thumbnail preview | |

### TC-12.7 — Attachment validation

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Attempt to upload a file type not in the allowed list (e.g. `.docx`) | Error: "unsupported file type" shown | |
| 2 | Attempt to upload a file larger than 10MB | Error: "exceeds 10MB" shown | |
| 3 | Add 10 files (reaching the maximum) | Drop zone disappears; no more files can be added | |

### TC-12.8 — Duplicate expense warning

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Create an expense: Category = Maintenance, Amount = `200`, Date = today, Supplier = "XYZ Corp" | Expense saved successfully | |
| 2 | Create another expense with the same category, amount, and supplier on the same date | A non-blocking amber warning banner appears: "A similar expense was already recorded on [date]" | |
| 3 | The form still submits successfully despite the warning | Second expense saved; both appear in listing | |

### TC-12.9 — Cancel navigation

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Fill in some fields then click **Cancel** | Navigates back (expense not saved) | |

---

## Section 13 — Edit Expense (Epic 5)

**Route:** `/financial/expenses/[id]/edit`

### TC-13.1 — Form pre-filled on edit

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open an existing expense detail page | Click **Edit** button | |
| 2 | Verify all fields are pre-filled: Category, Description, Amount, Date, Supplier, Invoice Number | Values match the saved expense | |
| 3 | Verify existing attachments are shown with a ✕ (mark for removal) button | Existing files visible in the attachment grid | |

### TC-13.2 — Edit and save changes

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Change the Description | Field updates | |
| 2 | Change the Amount | Field updates | |
| 3 | Click **Save Changes** | Redirected to expense listing; updated values visible in the row | |

### TC-13.3 — Remove existing attachment

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | In edit mode, click ✕ on an existing attachment | Attachment becomes greyed out with strikethrough | |
| 2 | Click ✕ again to restore | Attachment returns to normal appearance | |
| 3 | Mark one attachment for removal and save | After save, removed attachment no longer appears in the detail page | |

### TC-13.4 — Add new attachments in edit mode

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | In edit mode, upload a new file via the drop zone | New file appears alongside existing ones | |
| 2 | Save the expense | Both old (surviving) and new attachment appear on the detail page | |

---

## Section 14 — Expense Detail Page (Epic 5)

**Route:** `/financial/expenses/[id]`

### TC-14.1 — All fields displayed

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open an expense with all fields filled | Category icon + label visible at top; all fields present: Description, Amount (formatted), Date, Supplier, Invoice Number, Registered by (name + datetime) | |
| 2 | Open an expense where Supplier and Invoice Number were left empty | Both fields show `—` | |

### TC-14.2 — Attachments section

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Open an expense with no attachments | Attachments section is not shown | |
| 2 | Open an expense with one image attachment | Attachments card visible; image thumbnail rendered | |
| 3 | Open an expense with one PDF attachment | PDF icon and filename shown; thumbnail is a file icon | |

### TC-14.3 — Image lightbox

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Click on an image thumbnail | Lightbox overlay opens with full-size image | |
| 2 | Click outside the image (on the overlay) | Lightbox closes | |
| 3 | Open lightbox again; press **Escape** key | Lightbox closes | |
| 4 | Verify close button (✕) is present and focused automatically | Close button visible; receives focus | |

### TC-14.4 — PDF attachment behaviour

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Click on a PDF file icon | File opens in a new browser tab (or download dialog) | |
| 2 | Click the Download button (↓) on any attachment | File download initiates | |

### TC-14.5 — Edit and Delete shortcuts from detail

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Click **Edit** on the detail page | Navigates to edit form pre-filled | |
| 2 | Click **Delete** on the detail page | Confirmation dialog opens | |
| 3 | Confirm deletion | Redirected to expense listing; deleted expense no longer visible | |
| 4 | Open detail page; click **Delete**; dismiss dialog | Remains on detail page; expense not deleted | |

---

## Section 15 — Navigation & UI Smoke Tests

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Click **Financial** in the sidebar | Submenu expands showing: Dashboard, Payments, Fees, Budgets, Expenses, Reports | |
| 2 | Click **Budgets** | Navigates to `/financial/budgets` | |
| 3 | Click **Expenses** | Navigates to `/financial/expenses` | |
| 4 | Click **Reports** | Navigates to `/financial/reports` | |
| 5 | Click the top-level **Dashboard** entry (or the app logo/home link) | Navigates to `/admin` — the main admin dashboard | |
| 6 | Breadcrumb on budget detail page | Shows: Financial > Budgets > [Fiscal Year v[N]] | |
| 7 | Breadcrumb on revision wizard | Shows correct path back to budget detail | |
| 8 | Breadcrumb on expense detail page | Shows: Financial > Expenses > [description] | |
| 9 | All pages render in both **PT** and **EN** without missing translation keys | No raw translation key strings (e.g. `expenses.table.category`, `dashboard.kpi.balance`) visible in any language | |
| 10 | All amount fields display in Portuguese locale format (€ 1.234,56) | Amounts formatted correctly throughout, including Dashboard KPI values and Report totals | |
| 11 | Category icons render on expense listing, detail, KPI cards, and dashboard donut chart | Icons visible and color-coded correctly in all locations | |

---

## Section 16 — Admin Dashboard (Epic 6)

**Route:** `/admin`

### TC-16.1 — Dashboard landing and time-of-day greeting

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to the Admin Dashboard | Page loads; PageHeader shows "Dashboard" title | |
| 2 | Verify greeting adapts to time of day (e.g. "Good morning, Admin" before noon) | Greeting is contextual to current local time | |
| 3 | Verify "Last updated: HH:MM" timestamp is visible | Timestamp shows the time of the last data fetch | |
| 4 | Verify a **↺ Refresh** button is visible next to the timestamp | Button present | |
| 5 | Click **↺ Refresh** | Dashboard data reloads; "Last updated" timestamp updates to current time | |

### TC-16.2 — KPI Cards

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Verify 4 KPI cards are rendered in a row on desktop | Cards: Balance, Outstanding, Overdue, Open Tickets | |
| 2 | **Balance** card — verify it shows a euro amount and a trend indicator (↑/↓/→) vs last month | Amount formatted as €X.XXX,XX; trend visible | |
| 3 | **Outstanding** card — verify it shows the total outstanding amount and a secondary metric (charge count) | Amount + "N charges" subtitle visible | |
| 4 | **Overdue** card — verify it shows the total overdue amount with charge count | Amount + "N charges" subtitle visible | |
| 5 | **Open Tickets** card — verify it shows a ticket count (no trend) | Count shown; no trend arrow | |
| 6 | On tablet (768–1023px viewport): cards render in a 2×2 grid | Grid reflows to 2 columns | |
| 7 | On mobile (<768px): all cards stack in a single column | Single-column layout | |

### TC-16.3 — Revenue vs Expenses Chart

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Locate the **Revenue vs Expenses** grouped bar chart | Chart is visible with monthly bars | |
| 2 | Verify both Revenue (primary color) and Expenses (muted color) bars are shown per month | Two bars per month, with a legend | |
| 3 | Verify the X-axis shows month labels and the Y-axis shows euro amounts | Labels present | |
| 4 | Expand the accessible data table below the chart (click summary "Data table: Revenue vs Expenses") | A table with month, revenue, expenses columns renders | |
| 5 | Verify the table data matches the bars visually | Values consistent between chart and table | |

### TC-16.4 — Collection Status Panel

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Locate the **Collection Status** panel | Panel visible alongside the bar chart | |
| 2 | Verify it shows a segmented progress bar with Paid (green), Pending (yellow), Overdue (red) segments | Three colored segments proportional to amounts | |
| 3 | Verify individual amounts and percentages are shown below the bar | "Paid: €X,XX", "Pending: €X,XX", "Overdue: €X,XX" visible | |
| 4 | Click **"View all charges →"** link | Navigates to the fees or charges listing | |

### TC-16.5 — Top Debtors List

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Locate the **Top Debtors** panel | Panel visible with a ranked list | |
| 2 | Verify each row shows: rank, unit identifier, owner name, total outstanding amount, charge count | All fields present | |
| 3 | For a unit where ALL outstanding charges are `PENALTY` kind: verify a **"Penalty only"** badge is shown next to the amount | Red small badge displayed | |
| 4 | For a unit with BUDGET arrears (no penalty-only case): verify no badge is shown | No badge | |
| 5 | Click **"View all outstanding →"** link | Navigates to the payments or charges listing | |

### TC-16.6 — Expenses by Category Donut Chart

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Locate the **Expenses by Category** donut chart | Pie/donut chart is visible | |
| 2 | Verify slices match the 7 expense categories with their correct colors | Maintenance = amber, Cleaning = blue, Insurance = navy, Elevator = gray, Utilities = amber, Administration = navy, Other = gray | |
| 3 | Hover over a slice (or check legend) — verify category name and percentage shown | Tooltip or label shows category + % | |
| 4 | Expand the accessible data table below the chart | Table with category, amount, percentage columns | |

### TC-16.7 — Reserve Fund Panel

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Locate the **Reserve Fund** panel at the bottom of the dashboard | Full-width card visible | |
| 2 | Verify it shows: Current balance (€), Minimum Required (€), and compliance status | All three values present | |
| 3 | If balance ≥ minimum required: compliance badge shows ✅ and "Above minimum (X% of annual budget)" | Green/success status, percentage is dynamic from active budget (not hardcoded) | |
| 4 | Verify the RF percentage shown (e.g. "10% of annual budget") matches the active budget's `reserveFundPercentage` field | Percentage matches budget configuration | |
| 5 | Verify the **Monthly Contribution** amount is shown | Amount displayed | |
| 6 | Verify a 12-month sparkline trend is rendered | Small line chart showing balance history | |

### TC-16.8 — Fiscal Year Selector

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Locate the **Fiscal Year** selector in the page header | Dropdown present defaulting to the current year | |
| 2 | Open the dropdown | 5 years available (current year and surrounding years) | |
| 3 | Select a different year | All KPI cards, charts, and panels reload with data for the selected year | |
| 4 | Switch back to the current year | Data resets to current year | |

---

## Section 17 — Financial Reports (Epic 6)

**Route:** `/financial/reports`

### TC-17.1 — Reports page structure

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Navigate to Financial > Reports | Page loads with title "Financial Reports" | |
| 2 | Verify the Report Selector card is shown with: Report Type dropdown, Start/End date pickers, Quick period buttons, Generate button | All controls present | |
| 3 | Verify Report Type dropdown offers 3 options: **Balance Sheet**, **Payment List**, **Expense List** | All 3 types available | |
| 4 | Before generating a report: verify the preview area shows an empty/prompt state | "Generate a report to see results" or similar | |

### TC-17.2 — Quick period buttons

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Click **This Month** quick button | Start date = first day of current month, End date = today | |
| 2 | Click **This Quarter** | Start date = first day of current quarter, End date = today | |
| 3 | Click **This Year** | Start date = 01/01/current year, End date = today | |
| 4 | Click **Last Year** | Start date = 01/01/last year, End date = 31/12/last year | |

### TC-17.3 — Date range validation

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Set End date earlier than Start date and click Generate | Inline error shown: end date must be after start date | |
| 2 | Leave Start or End date empty and click Generate | Error or button disabled | |

### TC-17.4 — Balance Sheet: Revenue section

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Select Report Type = **Balance Sheet**, set period to a range with known data, click **Generate** | Report preview renders | |
| 2 | Verify **REVENUE** section contains 5 lines: Ordinary Fees Collected, Extraordinary Fees Collected, Reserve Fund Contributions, Penalty Income, Adjustments | All 5 lines present | |
| 3 | Verify **Total Revenue** = sum of all 5 lines | Footer total is correct | |
| 4 | If Adjustments are positive: line shows `+€ X,XX` format | Plus sign visible | |
| 5 | If Adjustments are negative: line shows `−€ X,XX` (proper minus sign U+2212, not a hyphen) | Minus sign visible | |

### TC-17.5 — Balance Sheet: Expenses section

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Verify **EXPENSES** section lists all 7 categories: Maintenance, Cleaning, Insurance, Elevator, Utilities, Administration, Other | All categories present (even if €0,00 for some) | |
| 2 | Verify **Total Expenses** = sum of all category lines | Footer total correct | |

### TC-17.6 — Balance Sheet: Net Balance and Reserve Fund

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Verify **NET BALANCE** = Total Revenue − Total Expenses | Calculation correct | |
| 2 | Verify **Reserve Fund Balance** is shown as an informational line (not included in revenue or expense subtotals) | RF balance displayed separately below NET BALANCE | |
| 3 | Verify amounts are aligned using tabular-nums (monospace) formatting | Decimal points visually aligned | |

### TC-17.7 — Payment List report

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Select Report Type = **Payment List**, set a date range, click **Generate** | Table report renders | |
| 2 | Verify columns: Date, Receipt #, Unit, Owner, Amount, Method, Reference, **Charge Kind** | All 8 columns present | |
| 3 | Verify Charge Kind column shows badge/text values: BUDGET, PENALTY, ADJUSTMENT as appropriate | Each payment row has a kind value | |
| 4 | A payment covering multiple charge kinds shows the kind(s) applied | Multiple kinds may appear if payment was split | |

### TC-17.8 — Expense List report

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Select Report Type = **Expense List**, set a date range, click **Generate** | Table report renders | |
| 2 | Verify columns: Date, Category, Supplier, Description, Amount | All 5 columns present | |
| 3 | Verify Category values are translated (not raw enum values) | "Maintenance" not "MAINTENANCE" in PT/EN | |

### TC-17.9 — PDF Export

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | With any report generated, click **📄 Export PDF** | PDF file download initiates | |
| 2 | Open the downloaded PDF | A4 landscape layout; condominium header (name, fiscal ID, address) visible | |
| 3 | Verify report title, period, and all revenue/expense lines appear correctly | Content matches the on-screen preview | |
| 4 | Verify amounts in PDF use the same signed format (e.g. +€/−€ for adjustments) | PDF matches screen presentation | |

### TC-17.10 — CSV Export

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | With any report generated, click **📊 Export CSV** | CSV file download initiates | |
| 2 | Open the CSV in a spreadsheet application | Columns and data rows are present; header row matches column names | |
| 3 | Verify monetary values are parseable numbers (not formatted strings with € and commas) | Numbers can be summed in a spreadsheet formula | |

### TC-17.11 — Reports in PT and EN locale

| Step | Action | Expected Result | Pass/Fail |
|------|--------|-----------------|-----------|
| 1 | Switch app locale to **PT**, generate a Balance Sheet | Revenue/Expense labels appear in Portuguese | |
| 2 | Switch to **EN**, generate same report | Labels appear in English; amounts still use locale formatting | |

---

## Regression Checks

These are quick checks to ensure Epic 4.1/4.2/5/6 changes did not break existing flows.

| Area | Check | Pass/Fail |
|------|-------|-----------|
| Payment Registration | Register a payment against an ordinary charge | |
| Payment Registration | Register a partial payment — charge status → PARTIAL | |
| Payment Registration | Overpayment warning still appears | |
| PDF Receipt | Download PDF from payment detail | |
| Resend Email | Resend receipt from payment detail | |
| Payments Listing | KPI cards (This Month, Outstanding, Overdue) load | |
| Unit Detail | Owner assignment, deactivation still work | |
| Fee Creation | Old fee wizard (non-extraordinary) still works | |
| Expenses | Create expense with no attachments — saves correctly | |
| Expenses | Delete expense from listing — confirm dialog works | |
| Expenses | Expense KPI cards update after adding/deleting expenses | |
| Dashboard | Navigating to `/admin` loads without errors or blank sections | |
| Dashboard | Switching fiscal year refreshes all 4 KPI cards and charts | |
| Dashboard | Reserve Fund panel reflects the active budget's RF percentage (not hardcoded 10%) | |
| Reports | Generating a Balance Sheet with no data in period shows €0,00 lines (not an error) | |
| Reports | PDF export works for all 3 report types | |
| Reports | CSV export works for all 3 report types | |

---

## Notes / Defects Found

| ID | Area | Description | Severity | Screenshot |
|----|------|-------------|----------|-----------|
| | | | | |
| | | | | |
| | | | | |

---

## Sign-off

| Tester | Date | Result (Pass / Fail / Partial) |
|--------|------|-------------------------------|
| | | |
