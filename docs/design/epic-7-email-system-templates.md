# Design Spec — Email System & Templates (Epic 7)

> **Epic:** #21 — Email System & Templates
> **Status:** Draft — Pending Senior Dev feasibility review. **Extended 2026-12-18** for the Epic 4.1/4.2 fee-model restructure: 4 new templates (AnnualBudgetActivation, MidYearRevision, PenaltyApplied, CreditApplied) and a revision of the Payment Receipt template for `Charge.kind` grouping. The additions are pending Tech Lead PM feasibility review, same as the original 7.
> **Designer:** Design-Agent
> **Date:** 2026-03-22 (original) / 2026-12-18 (extension)
> **Depends on:** Epic 1 Design System, Epic 4 Payments, Epic 4.1/4.2 Fee Model Restructure

---

## User goal

Unit owners receive professional, clear, bilingual emails for all important events (receipts, reminders, announcements, ticket updates). The administrator can trust that the system sends the right email at the right time. All emails reinforce the CondoGest brand and are readable on any device.

---

## Email Design System

### Master Template Structure

All emails share a common structure:

```
┌─────────────────────────────────────────────────────┐
│                                                      │
│  ┌──────────────────────────────────────────────┐   │
│  │ HEADER                                        │   │
│  │ 🏢 CondoGest                                  │   │
│  │ [Condominium Name]                            │   │
│  └──────────────────────────────────────────────┘   │
│                                                      │
│  ┌──────────────────────────────────────────────┐   │
│  │ BODY                                          │   │
│  │                                               │   │
│  │ [Email-specific content]                      │   │
│  │                                               │   │
│  │ [Primary CTA Button]                          │   │
│  │                                               │   │
│  └──────────────────────────────────────────────┘   │
│                                                      │
│  ┌──────────────────────────────────────────────┐   │
│  │ FOOTER                                        │   │
│  │ © 2026 [Condominium Name]                     │   │
│  │ [Address]                                     │   │
│  │ This is an automated message from CondoGest   │   │
│  │ Manage notification preferences                │   │
│  └──────────────────────────────────────────────┘   │
│                                                      │
└─────────────────────────────────────────────────────┘
```

### Email Design Tokens

| Token             | Value                        | Notes                                                               |
| ----------------- | ---------------------------- | ------------------------------------------------------------------- |
| Max width         | 600px                        | Standard email width                                                |
| Background        | `#F8FAFC`                    | Light gray outer background                                         |
| Card background   | `#FFFFFF`                    | White content area                                                  |
| Header background | `#2A3F6F`                    | Primary navy                                                        |
| Header text       | `#FFFFFF`                    | White on navy                                                       |
| Body text         | `#0F172A`                    | Dark foreground                                                     |
| Muted text        | `#64748B`                    | Secondary text, footer                                              |
| CTA button        | `#2A3F6F` bg, `#FFFFFF` text | Primary action                                                      |
| Link color        | `#0EA5E9`                    | Accent blue                                                         |
| Border            | `#E2E8F0`                    | Dividers                                                            |
| Font              | System font stack            | `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` |
| Body font size    | 16px                         |                                                                     |
| Small text        | 14px                         | Captions, footer                                                    |

**Rationale:** Email clients have limited CSS support. We use system fonts (no web fonts), table-based layouts, and inline styles. Colors match the app palette for brand consistency.

---

## Email Templates

### 1. Payment Receipt

**Trigger:** After payment registration
**Recipient:** Unit owner
**Attachment:** PDF receipt

**Revised 2026-12-18 (Epic 4.1/4.2):** line items are no longer a flat list.
Group by `Charge.kind` (`BUDGET`, `PENALTY`, `ADJUSTMENT`) and only render a
group if the receipt contains at least one charge of that kind. Within the
`BUDGET` group, a reserve-fund charge renders as an indented sub-line
(`↳`) directly under the ordinary charge it belongs with, never as its own
top-level row.

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  Olá João,                           (or "Hello João,")

  O seu pagamento foi registado com sucesso.
  (Your payment has been successfully registered.)

  ┌────────────────────────────────────────────────┐
  │ Recibo / Receipt:    REC-2026-047              │
  │ Valor / Amount:      € 1.022,50                │
  │ Método / Method:     Transferência Bancária     │
  │ Data / Date:         22 de março de 2026        │
  │                                                 │
  │ Quotas / Fees:                                  │
  │ • Quota Ordinária — Março 2026      € 450,00    │
  │     ↳ Fundo de Reserva               € 45,00    │
  │ • Quota Ordinária — Abril 2026      € 450,00    │
  │     ↳ Fundo de Reserva               € 45,00    │
  │                                                 │
  │ Penalidades / Penalties:                        │
  │ • Penalidade — atraso Fev 2026       € 22,50    │
  │                                                 │
  │ Ajustes / Adjustments:                          │
  │ • Ajuste manual — correção quota     € 10,00    │
  │                                     ─────────    │
  │ Total pago / Total paid:          € 1.022,50    │
  └────────────────────────────────────────────────┘

  O recibo em PDF encontra-se em anexo.
  (The PDF receipt is attached.)

        [Ver no Portal / View in Portal]

┌─ Footer ─────────────────────────────────────────────┐
│  © 2026 [Condominium Name] • [Address]                │
│  Mensagem automática do CondoGest                     │
└──────────────────────────────────────────────────────┘
```

**Group labels:** "Quotas / Fees" (`BUDGET`), "Penalidades / Penalties"
(`PENALTY`), "Ajustes / Adjustments" (`ADJUSTMENT`). Each group's items are
ordered by `dueDate` ascending; within `BUDGET`, each ordinary charge is
immediately followed by its reserve-fund sub-line before the next ordinary
charge.

**Props (additions):** `lineItems: { kind: 'BUDGET' | 'PENALTY' | 'ADJUSTMENT'; label: string; period?: string; amount: Decimal; children?: { label: string; amount: Decimal }[] }[]` — pre-grouped and pre-sorted by the caller; the template only renders, it does not re-derive grouping.

[Tech question for Tech Lead PM: in the current schema, the reserve-fund ↔
ordinary sibling relationship lives on `Quota.parentQuotaId` (the RF quota
references its ordinary sibling), not on `Charge.parentChargeId` —
`parentChargeId` is populated for `PENALTY`/`ADJUSTMENT` charges referencing
the `BUDGET` charge they act on (see `daily-financial-sweep`). Please confirm
in #56 whether the receipt-building code resolves the RF sub-line via
`charge.quota.parentQuotaId` (matching the sibling charge by `unitId` +
`dueDate`) or whether `parentChargeId` will also be populated for RF charges
going forward — the design intent (RF always indented under its ordinary
charge) holds either way, only the lookup path differs.]

### 2. Payment Reminder (Overdue)

**Trigger:** Cron job (overdue-reminders)
**Recipient:** Unit owner with overdue charges
**Tone:** Firm but respectful

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  Olá João,

  Tem pagamentos pendentes no condomínio.
  (You have outstanding payments.)

  ┌─────────────────────────────────────────────────┐
  │ ⚠️ Valores em atraso / Overdue amounts            │
  │                                                  │
  │ • Quota Ordinária Mar 2026  € 450,00  (12 dias) │
  │ • Quota Ordinária Fev 2026  € 450,00  (42 dias) │
  │                             ─────────            │
  │   Total em atraso:          € 900,00             │
  └─────────────────────────────────────────────────┘

  Por favor regularize os pagamentos em atraso.
  (Please settle your outstanding payments.)

         [Ver detalhes / View Details]

┌─ Footer ─────────────────────────────────────────────┐
```

### 3. General Announcement

**Trigger:** Admin publishes announcement with "send email" toggled on
**Recipient:** All active owners

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  [TYPE BADGE: ⚠️ AVISO / WARNING]

  Manutenção do Elevador
  (Elevator Maintenance)

  ─────────────────────────────────────

  O elevador estará indisponível no dia 25 de março,
  das 9:00 às 17:00, para manutenção anual.

  (The elevator will be unavailable on March 25th,
  from 9:00 to 17:00, for annual maintenance.)

  ─────────────────────────────────────

        [Ver no Portal / View in Portal]

┌─ Footer ─────────────────────────────────────────────┐
```

**Type badge styling:**

- INFO: Blue background, ℹ️ icon
- WARNING: Amber background, ⚠️ icon
- URGENT: Red background, 🚨 icon
- MAINTENANCE: Gray background, 🔧 icon

### 4. New Ticket Notification (to Admin)

**Trigger:** Owner creates a new ticket
**Recipient:** Administrator

```
  Nova ocorrência reportada por João Silva (Fração A)
  (New issue reported by João Silva (Unit A))

  ┌────────────────────────────────────────────────┐
  │ Título:      Fuga de água no hall               │
  │ Categoria:   Canalização                        │
  │ Prioridade:  🔴 Alta                            │
  │ Data:        22/03/2026                         │
  └────────────────────────────────────────────────┘

         [Ver Ocorrência / View Ticket]
```

### 5. Ticket Status Update (to Owner)

**Trigger:** Admin changes ticket status
**Recipient:** Ticket reporter

```
  A sua ocorrência foi atualizada.
  (Your issue has been updated.)

  ┌────────────────────────────────────────────────┐
  │ "Fuga de água no hall"                          │
  │                                                 │
  │ Estado anterior:  🟡 Aberto                     │
  │ Novo estado:      🔵 Em Progresso               │
  │                                                 │
  │ Comentário do administrador:                    │
  │ "O canalizador virá amanhã às 10:00."           │
  └────────────────────────────────────────────────┘

         [Ver Ocorrência / View Ticket]
```

### 6. Welcome / Account Activation

**Trigger:** Admin invites a new user
**Recipient:** New user
**Contains:** Magic link for first login

```
  Bem-vindo ao CondoGest!
  (Welcome to CondoGest!)

  Olá João,

  Foi registado como proprietário da Fração A no
  condomínio [Condominium Name].

  (You have been registered as the owner of Unit A
  at [Condominium Name].)

  Para aceder ao portal, clique no botão abaixo:
  (To access the portal, click the button below:)

        [Aceder ao Portal / Access Portal]

  Este link expira em 24 horas.
  (This link expires in 24 hours.)
```

### 7. Monthly Summary (to Admin)

**Trigger:** Cron job (monthly-summary), beginning of month
**Recipient:** Administrator

```
  Resumo Mensal — Março 2026
  (Monthly Summary — March 2026)

  ┌────────────────────────────────────────────────┐
  │ 💰 Receitas        € 9.200,00                  │
  │ 💸 Despesas        € 3.400,00                   │
  │ 📊 Saldo           € 5.800,00                   │
  │                                                 │
  │ ✅ Quotas pagas    72% (26 de 36)               │
  │ ⏳ Pendentes       5 quotas (€ 2.100)           │
  │ 🔴 Em atraso       5 quotas (€ 1.500)           │
  │                                                 │
  │ 🎫 Ocorrências     4 abertas, 2 resolvidas      │
  │ 💰 Fundo reserva  € 8.450,00 (✅ acima 10%)     │
  └────────────────────────────────────────────────┘

        [Ver Dashboard / View Dashboard]
```

### 8. Annual Budget Activation

> Added 2026-12-18 for the Epic 4.1/4.2 fee-model restructure.

**Trigger:** Admin activates an `AnnualBudget` (status → `ACTIVE`), including the first activation of a fiscal year's budget
**Recipient:** All active owners of the condominium (bulk send)
**Tone:** Informative, neutral-to-positive — this is routine condo governance, not a warning
**Language:** Send in recipient's preferred language (not bilingual-inline)

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  Olá João,

  O orçamento para o ano de 2026 foi aprovado e está
  em vigor a partir de 1 de janeiro de 2026.
  (The budget for 2026 has been approved and is in
  effect from January 1, 2026.)

  ┌────────────────────────────────────────────────┐
  │ 📅 Orçamento 2026 — em vigor / Budget 2026 — active │
  │                                                 │
  │ Novas quotas mensais / New monthly instalments: │
  │ • Quota Ordinária              € 450,00 / mês   │
  │     ↳ Fundo de Reserva          € 45,00 / mês   │
  │                                                 │
  │ 12 prestações, com vencimento no dia 8 de       │
  │ cada mês.                                       │
  │ (12 instalments, due on the 8th of each month.) │
  └────────────────────────────────────────────────┘

  Pode consultar o orçamento completo no portal.
  (You can view the full budget in the portal.)

        [Ver Orçamento / View Budget]

┌─ Footer ─────────────────────────────────────────────┐
```

**Props:** `condominiumName`, `ownerName`, `fiscalYear`, `effectiveDate` (derived from `effectiveFromMonth` + `dueDayOfMonth`), `feeLines: { label: string; monthlyAmount: Decimal; isReserveFund: boolean }[]` (RF lines rendered indented under their ordinary sibling, same rule as the receipt), `installments`, `dueDayOfMonth`, `portalUrl`.

### 9. Mid-Year Budget Revision

> Added 2026-12-18 for the Epic 4.1/4.2 fee-model restructure.

**Trigger:** Admin revises an active budget mid-year (new `AnnualBudget` version supersedes the current one), which generates either new `ADJUSTMENT` charges or a `UnitCreditEntry` credit per affected unit
**Recipient:** Owners of units affected by the revision
**Tone:** Two distinct variants — a unit either owes more or receives a credit, never both in the same email. The "owe more" variant uses the same warning framing as Payment Reminder; the "credit" variant is friendly, closer to Credit Applied (§11).
**Language:** Send in recipient's preferred language

**Variant A — owes more (warning framing):**

```
  Olá João,

  O orçamento do condomínio foi revisto. Em consequência,
  foram geradas quotas de ajuste para a sua fração.
  (The condominium's budget has been revised. As a result,
  adjustment charges were generated for your unit.)

  ┌─────────────────────────────────────────────────┐
  │ ⚠️ Ajuste ao orçamento / Budget adjustment         │
  │                                                  │
  │ Meses afetados / Affected months:                │
  │ • Março 2026   + € 25,00                         │
  │ • Abril 2026   + € 25,00                         │
  │                             ─────────            │
  │   Total adicional:          € 50,00              │
  └─────────────────────────────────────────────────┘

  Estas quotas de ajuste seguem as mesmas regras de
  pagamento e vencimento das restantes quotas.
  (These adjustment charges follow the same payment and
  due-date rules as other fees.)

         [Ver detalhes / View Details]
```

**Variant B — credit applied (friendly framing):**

```
  Olá João,

  O orçamento do condomínio foi revisto. Em consequência,
  foi atribuído um crédito à sua fração.
  (The condominium's budget has been revised. As a result,
  a credit was applied to your unit.)

  ┌─────────────────────────────────────────────────┐
  │ ✅ Crédito atribuído / Credit applied             │
  │                                                  │
  │ Meses afetados / Affected months:                │
  │ • Março 2026   − € 15,00                         │
  │ • Abril 2026    − € 15,00                        │
  │                             ─────────            │
  │   Crédito total:            € 30,00              │
  │                                                  │
  │ Este valor será usado automaticamente para       │
  │ pagar as suas próximas quotas.                   │
  │ (This amount will be used automatically to pay   │
  │ your upcoming fees.)                             │
  └─────────────────────────────────────────────────┘

         [Ver detalhes / View Details]
```

**Props:** `condominiumName`, `ownerName`, `fiscalYear`, `revisionVersion`, `variant: 'MORE_OWED' | 'CREDIT'`, `affectedMonths: { label: string; amount: Decimal }[]` (signed for display: `+` for `MORE_OWED`, `−` for `CREDIT`), `totalAmount: Decimal`, `portalUrl`. `MORE_OWED` corresponds to new `ADJUSTMENT` charges created per affected month; `CREDIT` corresponds to a positive `UnitCreditEntry` (source `BUDGET_REVISION`) added to the unit's balance.

### 10. Penalty Applied

> Added 2026-12-18 for the Epic 4.1/4.2 fee-model restructure.

**Trigger:** The daily financial-sweep cron creates a `PENALTY` charge against an overdue charge once the condominium's grace period (`penaltyGracePeriodDays`) has elapsed
**Recipient:** Unit owner
**Tone:** Factual, not punitive — state what happened and what's now due, nothing more. No red/urgent iconography; this is a routine, rules-based consequence, not an escalation.
**Language:** Send in recipient's preferred language

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  Olá João,

  O prazo de carência para o pagamento abaixo terminou e
  foi aplicada uma penalidade por atraso, de acordo com o
  regulamento do condomínio.
  (The grace period for the payment below has ended and a
  late-payment penalty has been applied, per the
  condominium's by-laws.)

  ┌────────────────────────────────────────────────┐
  │ Quota em atraso / Overdue charge:                │
  │ Quota Ordinária — Fevereiro 2026    € 450,00    │
  │ Vencimento / Due date:    08/02/2026            │
  │                                                 │
  │ Penalidade aplicada / Penalty applied: € 22,50  │
  │                                     ─────────    │
  │ Total agora devido / Total now due:  € 472,50   │
  └────────────────────────────────────────────────┘

  Para evitar novas penalidades, regularize o pagamento
  o mais rapidamente possível.
  (To avoid further penalties, please settle the payment
  as soon as possible.)

         [Ver detalhes / View Details]

┌─ Footer ─────────────────────────────────────────────┐
```

**Props:** `condominiumName`, `ownerName`, `originalCharge: { label: string; amount: Decimal; dueDate: Date }`, `penaltyAmount: Decimal`, `penaltyBasis?: 'PERCENTAGE' | 'FLAT'`, `totalNowDue: Decimal` (= `originalCharge.amount` outstanding + `penaltyAmount`), `portalUrl`. Links the new `PENALTY` charge to `originalCharge` via `Charge.parentChargeId`.

### 11. Credit Applied

> Added 2026-12-18 for the Epic 4.1/4.2 fee-model restructure.

**Trigger:** A `UnitCreditEntry` (from an overpayment or a §9 `MORE_OWED`/`CREDIT` revision) is automatically applied to pay down one of the owner's charges
**Recipient:** Unit owner
**Tone:** Good news — the friendliest of the transactional emails; closer to Payment Receipt than to Payment Reminder/Penalty Applied in framing
**Language:** Send in recipient's preferred language

```
┌─ Header ─────────────────────────────────────────────┐
│  🏢 CondoGest — [Condominium Name]                    │
└──────────────────────────────────────────────────────┘

  Olá João,

  Boas notícias: usámos o seu saldo de crédito para pagar
  uma das suas quotas.
  (Good news: we used your credit balance to pay one of
  your fees.)

  ┌────────────────────────────────────────────────┐
  │ ✅ Crédito aplicado / Credit applied             │
  │                                                 │
  │ Valor aplicado / Amount applied:    € 45,00    │
  │ Quota paga / Fee paid:                          │
  │   Quota Ordinária — Maio 2026                   │
  │                                                 │
  │ Saldo de crédito restante / Remaining credit:   │
  │   € 15,00                                       │
  └────────────────────────────────────────────────┘

  Este saldo continuará a ser usado automaticamente nas
  próximas quotas.
  (This balance will continue to be used automatically
  against your upcoming fees.)

        [Ver no Portal / View in Portal]

┌─ Footer ─────────────────────────────────────────────┐
```

**Props:** `condominiumName`, `ownerName`, `creditAmountApplied: Decimal`, `chargeAppliedTo: { label: string; period: string }`, `remainingCreditBalance: Decimal` (omit the "remaining balance" line entirely, not show "€0,00", when it is zero), `portalUrl`.

---

## Email Preview (Admin Feature)

Admins can preview how emails look before the system sends them:

```
┌─ PageHeader ─────────────────────────────────────────┐
│ Email Templates                                       │
│ Preview automated email templates                     │
└──────────────────────────────────────────────────────┘

┌─ Template Selector ──────────────────────────────────┐
│ [Payment Receipt ▾]    Language: [PT ▾]              │
└──────────────────────────────────────────────────────┘

┌─ Preview ────────────────────────────────────────────┐
│ ┌──────────────────────────────────────────────┐     │
│ │ (Rendered email preview with sample data)    │     │
│ └──────────────────────────────────────────────┘     │
│                                                       │
│ 📱 [Mobile] [Desktop] 💻   ← responsive preview toggle│
└──────────────────────────────────────────────────────┘
```

---

## Accessibility notes

- All emails use semantic HTML (`<h1>`, `<p>`, `<table>`) not just `<div>` styling
- CTA buttons have descriptive text (not just "Click here")
- Sufficient color contrast in all email templates (tested against email client dark modes)
- Alt text on all images/icons
- Links are underlined (not just color-differentiated)
- Footer includes unsubscribe/preferences link

---

## Open questions

1. **Bilingual approach:** Full bilingual in every email (PT + EN side by side) or send in recipient's preferred language? → _Recommendation: Send in recipient's preferred language (from user.locale field). Simpler, cleaner, and respects the user's choice. Bilingual only for the welcome email (since we don't know preference yet)._
2. **Email sending domain:** Which domain for the "from" address? → _[Tech question for Senior Dev — affects Resend setup]_
3. **Retry policy — RESOLVED (2026-12-18, see #56):** 3 retries with exponential backoff (1s / 4s / 16s). Each outgoing email is tracked through a `PENDING → SENT` or `PENDING → FAILED` status. _UX note (unchanged): the admin-facing email log must show this final per-message status (Sent / Failed) so a failed delivery is visible and actionable rather than silent; intermediate retry attempts don't need their own UI state — only the terminal outcome._
