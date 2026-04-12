/**
 * E2E Test Seed
 *
 * Creates deterministic, isolated test data under a dedicated "E2E Test Condominium".
 * Idempotent: deletes any existing E2E data first, then recreates from scratch.
 *
 * Admin user:  e2e-admin@condogest.test
 * Owners:      e2e-owner1@condogest.test, e2e-owner2@condogest.test
 * Units:       E2E-101 (250‰), E2E-102 (250‰), E2E-201 (200‰),
 *              E2E-Shop-1 (150‰), E2E-Garage-1 (100‰), E2E-Storage-1 (50‰)
 *              Total = 1000‰
 * Fees:        1 ORDINARY (60% collected), 1 EXTRAORDINARY (0% collected)
 */

import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' })
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const prisma = new (PrismaClient as any)({ adapter })

const E2E_CONDO_NIF = '000000001'
const E2E_ADMIN_EMAIL = 'e2e-admin@condogest.test'
const E2E_OWNER1_EMAIL = 'e2e-owner1@condogest.test'
const E2E_OWNER2_EMAIL = 'e2e-owner2@condogest.test'
const E2E_EMAILS = [E2E_ADMIN_EMAIL, E2E_OWNER1_EMAIL, E2E_OWNER2_EMAIL]

async function cleanupE2EData() {
  // Find existing E2E condominium
  const existing = await prisma.condominium.findFirst({
    where: { nif: E2E_CONDO_NIF },
    select: { id: true },
  })

  if (existing) {
    const condoId = existing.id

    // Delete in FK-safe order (children before parents)
    const unitIds = await prisma.unit
      .findMany({ where: { condominiumId: condoId }, select: { id: true } })
      .then((us: { id: string }[]) => us.map((u) => u.id))

    await prisma.ticketComment.deleteMany({
      where: { ticket: { condominiumId: condoId } },
    })
    await prisma.ticket.deleteMany({ where: { condominiumId: condoId } })
    await prisma.announcement.deleteMany({ where: { condominiumId: condoId } })
    await prisma.expenseAttachment.deleteMany({
      where: { expense: { condominiumId: condoId } },
    })
    await prisma.expense.deleteMany({ where: { condominiumId: condoId } })
    await prisma.payment.deleteMany({ where: { condominiumId: condoId } })
    await prisma.charge.deleteMany({ where: { condominiumId: condoId } })
    await prisma.unitCreditEntry.deleteMany({ where: { condominiumId: condoId } })
    await prisma.annualBudget.deleteMany({ where: { condominiumId: condoId } })
    await prisma.quota.deleteMany({ where: { condominiumId: condoId } })

    if (unitIds.length > 0) {
      await prisma.unitOwnerHistory.deleteMany({
        where: { unitId: { in: unitIds } },
      })
      // Nullify FK references before deleting users/units
      await prisma.unit.updateMany({
        where: { condominiumId: condoId },
        data: { currentOwnerId: null },
      })
    }

    await prisma.user.updateMany({
      where: { condominiumId: condoId },
      data: { tenantUnitId: null },
    })
    await prisma.user.deleteMany({ where: { condominiumId: condoId } })
    await prisma.unit.deleteMany({ where: { condominiumId: condoId } })
    await prisma.condominium.delete({ where: { id: condoId } })
  }

  // Clean up any stale E2E verification tokens
  await prisma.verificationToken.deleteMany({
    where: { identifier: { in: E2E_EMAILS } },
  })
}

async function main() {
  console.log('[seed-e2e] Cleaning up existing E2E data...')
  await cleanupE2EData()

  // ── Condominium ────────────────────────────────────────────────────────────
  const condo = await prisma.condominium.create({
    data: {
      name: 'Condomínio Teste E2E',
      address: 'Rua dos Testes, 1, 1000-001 Lisboa',
      nif: E2E_CONDO_NIF,
      iban: 'PT50000000000000000000000',
      fiscalYear: 2026,
      reserveFundPercentage: 10.0,
      penaltyGracePeriodDays: 0,
      penaltyType: 'PERCENTAGE',
      penaltyValue: 5,
    },
  })
  console.log('[seed-e2e] Created condominium:', condo.id)

  // ── Users ──────────────────────────────────────────────────────────────────
  const admin = await prisma.user.create({
    data: {
      condominiumId: condo.id,
      email: E2E_ADMIN_EMAIL,
      name: 'Admin E2E',
      phone: '+351 21 000 0001',
      nif: '100000001',
      role: 'ADMIN',
      locale: 'pt',
      isActive: true,
    },
  })

  const owner1 = await prisma.user.create({
    data: {
      condominiumId: condo.id,
      email: E2E_OWNER1_EMAIL,
      name: 'Ana Silva',
      phone: '+351 21 000 0002',
      nif: '100000002',
      role: 'OWNER',
      locale: 'pt',
      isActive: true,
    },
  })

  const owner2 = await prisma.user.create({
    data: {
      condominiumId: condo.id,
      email: E2E_OWNER2_EMAIL,
      name: 'Bruno Costa',
      phone: '+351 21 000 0003',
      nif: '100000003',
      role: 'OWNER',
      locale: 'pt',
      isActive: true,
    },
  })

  console.log('[seed-e2e] Created 1 admin + 2 owners')

  // ── Units (total permilage = 1000‰) ───────────────────────────────────────
  const apt101 = await prisma.unit.create({
    data: {
      condominiumId: condo.id,
      identifier: 'E2E-101',
      type: 'APARTMENT',
      floor: '1º',
      permilage: 250,
      area: 85,
      currentOwnerId: owner1.id,
      isActive: true,
    },
  })

  const apt102 = await prisma.unit.create({
    data: {
      condominiumId: condo.id,
      identifier: 'E2E-102',
      type: 'APARTMENT',
      floor: '1º',
      permilage: 250,
      area: 90,
      currentOwnerId: owner2.id,
      isActive: true,
    },
  })

  const apt201 = await prisma.unit.create({
    data: {
      condominiumId: condo.id,
      identifier: 'E2E-201',
      type: 'APARTMENT',
      floor: '2º',
      permilage: 200,
      area: 75,
      currentOwnerId: null,
      isActive: true,
    },
  })

  const shop1 = await prisma.unit.create({
    data: {
      condominiumId: condo.id,
      identifier: 'E2E-Shop-1',
      type: 'SHOP',
      floor: 'R/C',
      permilage: 150,
      area: 40,
      currentOwnerId: null,
      isActive: true,
    },
  })

  const garage1 = await prisma.unit.create({
    data: {
      condominiumId: condo.id,
      identifier: 'E2E-Garage-1',
      type: 'GARAGE',
      floor: '-1',
      permilage: 100,
      area: 15,
      currentOwnerId: owner1.id,
      isActive: true,
    },
  })

  const storage1 = await prisma.unit.create({
    data: {
      condominiumId: condo.id,
      identifier: 'E2E-Storage-1',
      type: 'STORAGE',
      floor: '-1',
      permilage: 50,
      area: 8,
      currentOwnerId: owner2.id,
      isActive: true,
    },
  })

  const allUnits = [apt101, apt102, apt201, shop1, garage1, storage1]
  const totalPermilage = allUnits.reduce((sum, u) => sum + Number(u.permilage), 0)
  console.log(`[seed-e2e] Created 6 units (total permilage: ${totalPermilage}‰)`)

  // ── Fee 1: Ordinary — 60% collected ───────────────────────────────────────
  const dueDate1 = new Date('2026-02-10')
  const quota1 = await prisma.quota.create({
    data: {
      condominiumId: condo.id,
      type: 'ORDINARY',
      description: 'E2E - Quota Ordinária Janeiro',
      totalAmount: 1000,
      distributionMethod: 'BY_PERMILAGE',
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-01-31'),
      dueDate: dueDate1,
    },
  })

  // Create charges by permilage; mark first 4 as PAID (≈ 65% of total)
  const charges1 = []
  for (const unit of allUnits) {
    const amount = (1000 * Number(unit.permilage)) / 1000
    const charge = await prisma.charge.create({
      data: {
        condominiumId: condo.id,
        quotaId: quota1.id,
        unitId: unit.id,
        amount,
        status: 'PENDING',
        dueDate: dueDate1,
      },
    })
    charges1.push(charge)
  }

  // Pay the first 4 units (E2E-101, E2E-102, E2E-201, E2E-Shop-1) → 65% collected
  const paidUnits = [apt101, apt102, apt201, shop1]
  for (let i = 0; i < paidUnits.length; i++) {
    const charge = charges1[i]!
    const paidAmount = Number(charge.amount)
    await prisma.payment.create({
      data: {
        condominiumId: condo.id,
        chargeId: charge.id,
        unitId: charge.unitId,
        amount: paidAmount,
        method: 'TRANSFER',
        paymentDate: new Date('2026-02-05'),
        registeredById: admin.id,
        receiptNumber: `E2E-REC-${i + 1}`,
      },
    })
    await prisma.charge.update({
      where: { id: charge.id },
      data: { status: 'PAID', paidAmount, paidAt: new Date('2026-02-05') },
    })
  }
  console.log('[seed-e2e] Created ordinary fee (65% collected)')

  // ── Fee 2: Extraordinary — 0% collected ───────────────────────────────────
  const dueDate2 = new Date('2026-04-30')
  const quota2 = await prisma.quota.create({
    data: {
      condominiumId: condo.id,
      type: 'EXTRAORDINARY',
      description: 'E2E - Quota Extraordinária',
      totalAmount: 600,
      distributionMethod: 'EQUAL',
      periodStart: new Date('2026-04-01'),
      periodEnd: new Date('2026-04-30'),
      dueDate: dueDate2,
    },
  })

  // Equal distribution: €100 per unit (600 / 6)
  for (const unit of allUnits) {
    await prisma.charge.create({
      data: {
        condominiumId: condo.id,
        quotaId: quota2.id,
        unitId: unit.id,
        amount: 100,
        status: 'PENDING',
        dueDate: dueDate2,
      },
    })
  }
  console.log('[seed-e2e] Created extraordinary fee (0% collected)')

  console.log('[seed-e2e] ✓ E2E seed complete.')
}

main()
  .catch((e) => {
    console.error('[seed-e2e] Failed:', e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
