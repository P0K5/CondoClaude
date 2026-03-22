# Design Spec — Payment Registration & PDF Receipts (Epic 4)

> **Epic:** #18 — Payment Registration & PDF Receipts
> **Status:** Draft — Pending Senior Dev feasibility review
> **Designer:** Design-Agent
> **Date:** 2026-03-22
> **Depends on:** Epic 1 Design System, Epic 2 Units, Epic 3 Fees

---

## User goal

The administrator registers payments made by unit owners (bank transfers, MB WAY, cash, etc.), and the system automatically generates a sequential receipt, creates a PDF, and emails it to the owner. This must be fast (admins may batch-enter many payments) and error-resistant (financial data must be accurate).

---

## User flows

### Flow 1: Register a single payment
1. Admin navigates to **Financial > Payments**
2. Clicks **"+ Register Payment"**
3. **Select unit** → dropdown shows units with outstanding charges
4. **Outstanding charges** for that unit appear in a list (with amounts and due dates)
5. Admin selects the charge(s) to pay against
6. Enters: amount, payment method (dropdown), reference (optional), payment date, notes (optional)
7. System shows: receipt preview with auto-generated receipt number
8. Admin confirms → Payment saved → PDF generated → Email sent to owner
9. Success toast: "Payment registered. Receipt REC-2026-047 sent to joao@email.com"

### Flow 2: Register partial payment
1. Same as Flow 1, but admin enters an amount less than the charge total
2. System shows: "Partial payment — € 225,00 of € 450,00. Remaining: € 225,00"
3. Charge status updates to PARTIAL
4. Receipt generated for the partial amount

### Flow 3: Overpayment warning
1. Admin enters amount exceeding outstanding balance
2. System shows warning: "⚠️ Amount exceeds outstanding balance (€ 450,00). Overpayment of € 50,00."
3. Admin can proceed (credit applied) or correct the amount

---

## Screen layouts

### Payment Registration Form

- **Route:** `/admin/financial/payments/new` (or modal from fee detail page)

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Register Payment                                      │
│ Record a payment from a unit owner                    │
└──────────────────────────────────────────────────────┘

┌─ Step 1: Select Unit ────────────────────────────────┐
│                                                       │
│  Unit *  [🔍 Search units with outstanding charges ▾] │
│                                                       │
│  Selected: Unit A — João Silva                        │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Step 2: Outstanding Charges ────────────────────────┐
│                                                       │
│  ☑ Monthly Fee — Mar 2026      € 450,00   ● OVERDUE  │
│  ☑ Monthly Fee — Apr 2026      € 450,00   ● PENDING  │
│  ☐ Elevator Repair             € 600,00   ● PENDING  │
│                                                       │
│  Selected total: € 900,00                             │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Step 3: Payment Details ────────────────────────────┐
│                                                       │
│  Amount *          [€ 900,00_____]                    │
│                    ✓ Matches selected charges          │
│                                                       │
│  Payment Method *  [Bank Transfer      ▾]             │
│                                                       │
│  Reference         [PT50 0035 ... ____]  (optional)   │
│                                                       │
│  Payment Date *    [📅 22/03/2026]                    │
│                                                       │
│  Notes             [________________]    (optional)   │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Receipt Preview ────────────────────────────────────┐
│                                                       │
│  Receipt: REC-2026-047                                │
│  Will be sent to: joao@email.com                      │
│                                                       │
│                  [Cancel]  [Register Payment]         │
└──────────────────────────────────────────────────────┘
```

**Key interactions:**
- Unit search: Combobox with type-ahead. Shows unit identifier + owner name. Filtered to units with outstanding charges (but all units accessible via "Show all units" toggle).
- Charge selection: Checkboxes. Auto-fills amount with selected total. Admin can override amount (triggers partial/over payment logic).
- Amount field: Auto-populated from selected charges. If manually changed, show helper text explaining the difference.
- Receipt number: Auto-generated, read-only. Shown in preview for transparency.

### Payment Listing Page

- **Route:** `/admin/financial/payments`

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Payments                          [+ Register Payment]│
│ All registered payments                               │
└──────────────────────────────────────────────────────┘

┌─ KPI Cards ──────────────────────────────────────────┐
│ This Month     │ Outstanding    │ Overdue            │
│ € 12.450,00   │ € 3.200,00    │ € 1.800,00         │
│ ↑ 23 payments  │ 14 charges    │ 🔴 6 charges        │
└──────────────────────────────────────────────────────┘

┌─ FilterBar ──────────────────────────────────────────┐
│ [🔍 Search...]  [Unit ▾]  [Method ▾]  [Date range 📅]│
└──────────────────────────────────────────────────────┘

┌─ DataTable ──────────────────────────────────────────┐
│ Receipt     │ Unit │ Owner       │ Amount   │ Method │ Date     │ ⋮│
│─────────────┼──────┼─────────────┼──────────┼────────┼──────────┼──│
│ REC-2026-047│ A    │ João Silva  │ €900,00  │ Transf │ 22/03/26 │ ⋮│
│ REC-2026-046│ B    │ Maria Costa │ €225,00  │ MB WAY │ 21/03/26 │ ⋮│
│ REC-2026-045│ D    │ Ana Martins │ €450,00  │ Cash   │ 20/03/26 │ ⋮│
├──────────────────────────────────────────────────────┤
│ Showing 1-20 of 47 payments   [< 1 2 3 >]           │
└──────────────────────────────────────────────────────┘
```

**Row action (⋮):** View Details, Download Receipt (PDF), Resend Receipt Email

### Payment Detail Page

- **Route:** `/admin/financial/payments/[id]`

```
┌─ Breadcrumb ─────────────────────────────────────────┐
│ Financial > Payments > REC-2026-047                   │
└──────────────────────────────────────────────────────┘

┌─ Card: Payment Details ──────────────────────────────┐
│                                                       │
│  Receipt:    REC-2026-047                             │
│  Unit:       A — João Silva                           │
│  Amount:     € 900,00                                 │
│  Method:     Bank Transfer                            │
│  Reference:  PT50 0035 0000 1234 5678 9012 3          │
│  Date:       22/03/2026                               │
│  Registered: Admin User, 22/03/2026 14:32             │
│                                                       │
│  Charges Covered:                                     │
│  • Monthly Fee Mar 2026  € 450,00  (full)             │
│  • Monthly Fee Apr 2026  € 450,00  (full)             │
│                                                       │
│  [📄 Download Receipt]  [📧 Resend Email]             │
│                                                       │
└──────────────────────────────────────────────────────┘

┌─ Audit Trail ────────────────────────────────────────┐
│ 22/03/2026 14:32  Payment registered by Admin User    │
│ 22/03/2026 14:32  Receipt REC-2026-047 generated      │
│ 22/03/2026 14:33  Receipt emailed to joao@email.com   │
└──────────────────────────────────────────────────────┘
```

### PDF Receipt Template

The receipt PDF follows Portuguese condominium conventions:

```
┌─────────────────────────────────────────────────────┐
│                                                      │
│  CONDOMINIUM NAME                                    │
│  Full Address                                        │
│  NIF: 500 123 456                                    │
│                                                      │
│  ─────────────────────────────────────────────────   │
│                                                      │
│  RECIBO DE PAGAMENTO / PAYMENT RECEIPT               │
│  Nº REC-2026-047                                     │
│                                                      │
│  ─────────────────────────────────────────────────   │
│                                                      │
│  Fração / Unit:    A — 1.º Andar Direito             │
│  Proprietário:     João Manuel da Silva              │
│  NIF:              123 456 789                        │
│                                                      │
│  ─────────────────────────────────────────────────   │
│                                                      │
│  Descrição             Período         Valor         │
│  ──────────────────    ──────────      ──────        │
│  Quota Ordinária       Mar 2026        € 450,00      │
│  Quota Ordinária       Abr 2026        € 450,00      │
│                                        ──────        │
│                            Total:      € 900,00      │
│                                                      │
│  ─────────────────────────────────────────────────   │
│                                                      │
│  Método: Transferência Bancária                      │
│  Data:   22 de março de 2026                         │
│                                                      │
│  ─────────────────────────────────────────────────   │
│                                                      │
│  Registado por: Administração do Condomínio          │
│  Data de emissão: 22/03/2026                         │
│                                                      │
└─────────────────────────────────────────────────────┘
```

**PDF design tokens:**
- Font: Helvetica (PDF-safe, no custom font loading needed)
- Header: Condo name in 16pt bold, address in 10pt
- Section dividers: thin horizontal rules
- Amounts: right-aligned, bold for total
- Paper size: A4
- Bilingual: Labels in both Portuguese and English where applicable
- Colors: Minimal — navy header area, black text, no background colors (print-friendly)

---

## Design tokens / references

- Payment method icons: `Landmark` (transfer), `Smartphone` (MB WAY), `Banknote` (cash), `FileCheck` (check), `MoreHorizontal` (other)
- Receipt number uses `font-mono` styling
- Amount validation helper text: green checkmark when matching, amber when partial, red when overpayment

---

## Accessibility notes

- Charge selection checkboxes properly labeled with charge description and amount
- Amount field has `aria-describedby` linking to the helper text explaining match/partial/over status
- Receipt preview is a semantic summary, not just visual decoration
- PDF receipts should include document metadata (title, author) for accessibility
- Audit trail uses a `<dl>` (description list) for semantic structure

---

## Open questions

1. **Multi-charge allocation:** When amount doesn't match selected charges exactly, how to allocate? → *Recommendation: Apply to oldest charge first (FIFO). Show allocation preview before confirming.*
2. **Receipt email failure:** What if email sending fails? → *[Tech question for Senior Dev]* *UX recommendation: Show warning toast "Receipt saved but email failed. You can resend from payment details." Don't block the payment registration.*
3. **Batch payment entry:** Admins may need to enter many payments at once (e.g., after bank statement). Should we support batch entry in V1? → *Recommendation: Defer batch entry to V2. For V1, the single-payment form is sufficient. Ensure the form is fast to fill (keyboard-navigable, autocomplete, smart defaults).*
