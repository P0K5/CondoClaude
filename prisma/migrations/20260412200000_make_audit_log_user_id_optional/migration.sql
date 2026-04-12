-- AlterTable: make AuditLog.userId nullable to allow system-generated audit entries (e.g. cron jobs)
ALTER TABLE "AuditLog" ALTER COLUMN "userId" DROP NOT NULL;
