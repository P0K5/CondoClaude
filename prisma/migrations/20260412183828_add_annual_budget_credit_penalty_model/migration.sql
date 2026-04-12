/*
  Warnings:

  - You are about to drop the column `isRecurring` on the `Quota` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "BudgetStatus" AS ENUM ('DRAFT', 'ACTIVE', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "QuotaStatus" AS ENUM ('ACTIVE', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ChargeKind" AS ENUM ('BUDGET', 'PENALTY', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "CreditSource" AS ENUM ('BUDGET_REVISION', 'MANUAL');

-- CreateEnum
CREATE TYPE "PenaltyType" AS ENUM ('PERCENTAGE', 'FLAT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'BUDGET_ACTIVATED';
ALTER TYPE "AuditAction" ADD VALUE 'BUDGET_REVISED';
ALTER TYPE "AuditAction" ADD VALUE 'CREDIT_APPLIED';
ALTER TYPE "AuditAction" ADD VALUE 'PENALTY_CHARGED';

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'CREDIT';

-- DropForeignKey
ALTER TABLE "Charge" DROP CONSTRAINT "Charge_quotaId_fkey";

-- AlterTable
ALTER TABLE "Charge" ADD COLUMN     "kind" "ChargeKind" NOT NULL DEFAULT 'BUDGET',
ADD COLUMN     "parentChargeId" TEXT,
ALTER COLUMN "quotaId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Condominium" ADD COLUMN     "penaltyGracePeriodDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "penaltyType" "PenaltyType",
ADD COLUMN     "penaltyValue" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Quota" DROP COLUMN "isRecurring",
ADD COLUMN     "budgetId" TEXT,
ADD COLUMN     "parentQuotaId" TEXT,
ADD COLUMN     "penaltyEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "status" "QuotaStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE "AnnualBudget" (
    "id" TEXT NOT NULL,
    "condominiumId" TEXT NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "BudgetStatus" NOT NULL DEFAULT 'DRAFT',
    "ordinaryAnnualAmount" DECIMAL(12,2) NOT NULL,
    "reserveFundPercentage" DECIMAL(5,2) NOT NULL,
    "distributionMethod" "DistributionMethod" NOT NULL,
    "installments" INTEGER NOT NULL DEFAULT 12,
    "dueDayOfMonth" INTEGER NOT NULL,
    "effectiveFromMonth" INTEGER NOT NULL DEFAULT 1,
    "previousBudgetId" TEXT,
    "penaltyEnabled" BOOLEAN NOT NULL DEFAULT false,
    "approvedAt" TIMESTAMP(3),
    "approvedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnnualBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitCreditEntry" (
    "id" TEXT NOT NULL,
    "condominiumId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "source" "CreditSource" NOT NULL,
    "sourceRef" TEXT,
    "relatedPaymentId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UnitCreditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AnnualBudget_condominiumId_idx" ON "AnnualBudget"("condominiumId");

-- CreateIndex
CREATE INDEX "AnnualBudget_condominiumId_fiscalYear_status_idx" ON "AnnualBudget"("condominiumId", "fiscalYear", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AnnualBudget_condominiumId_fiscalYear_version_key" ON "AnnualBudget"("condominiumId", "fiscalYear", "version");

-- CreateIndex
CREATE INDEX "UnitCreditEntry_condominiumId_idx" ON "UnitCreditEntry"("condominiumId");

-- CreateIndex
CREATE INDEX "UnitCreditEntry_unitId_createdAt_idx" ON "UnitCreditEntry"("unitId", "createdAt");

-- CreateIndex
CREATE INDEX "Charge_parentChargeId_idx" ON "Charge"("parentChargeId");

-- CreateIndex
CREATE INDEX "Quota_budgetId_idx" ON "Quota"("budgetId");

-- CreateIndex
CREATE INDEX "Quota_parentQuotaId_idx" ON "Quota"("parentQuotaId");

-- AddForeignKey
ALTER TABLE "AnnualBudget" ADD CONSTRAINT "AnnualBudget_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualBudget" ADD CONSTRAINT "AnnualBudget_previousBudgetId_fkey" FOREIGN KEY ("previousBudgetId") REFERENCES "AnnualBudget"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitCreditEntry" ADD CONSTRAINT "UnitCreditEntry_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitCreditEntry" ADD CONSTRAINT "UnitCreditEntry_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quota" ADD CONSTRAINT "Quota_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "AnnualBudget"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quota" ADD CONSTRAINT "Quota_parentQuotaId_fkey" FOREIGN KEY ("parentQuotaId") REFERENCES "Quota"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_quotaId_fkey" FOREIGN KEY ("quotaId") REFERENCES "Quota"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_parentChargeId_fkey" FOREIGN KEY ("parentChargeId") REFERENCES "Charge"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Partial unique index: only one ACTIVE budget is allowed per (condominiumId, fiscalYear)
-- Prisma does not natively support partial indexes, so this is added as raw SQL.
CREATE UNIQUE INDEX "AnnualBudget_one_active_per_year" ON "AnnualBudget"("condominiumId", "fiscalYear") WHERE "status" = 'ACTIVE';
