-- AlterTable
ALTER TABLE "Charge" ADD COLUMN     "lastReminderSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Condominium" ADD COLUMN     "lastMonthlySummarySentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "overdueReminderOptOut" BOOLEAN NOT NULL DEFAULT false;
