-- AlterTable: Add soft-delete column to Expense
ALTER TABLE "Expense" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- CreateIndex: Composite index for fast listing queries filtering by soft-delete
CREATE INDEX "Expense_condominiumId_deletedAt_idx" ON "Expense"("condominiumId", "deletedAt");
