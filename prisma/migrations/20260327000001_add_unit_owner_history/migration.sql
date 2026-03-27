-- CreateTable
CREATE TABLE "UnitOwnerHistory" (
    "id"              TEXT NOT NULL,
    "unitId"          TEXT NOT NULL,
    "previousOwnerId" TEXT,
    "newOwnerId"      TEXT,
    "changedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedBy"       TEXT NOT NULL,

    CONSTRAINT "UnitOwnerHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UnitOwnerHistory_unitId_idx" ON "UnitOwnerHistory"("unitId");

-- CreateIndex
CREATE INDEX "UnitOwnerHistory_previousOwnerId_idx" ON "UnitOwnerHistory"("previousOwnerId");

-- CreateIndex
CREATE INDEX "UnitOwnerHistory_newOwnerId_idx" ON "UnitOwnerHistory"("newOwnerId");

-- AddForeignKey
ALTER TABLE "UnitOwnerHistory" ADD CONSTRAINT "UnitOwnerHistory_unitId_fkey"
    FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitOwnerHistory" ADD CONSTRAINT "UnitOwnerHistory_previousOwnerId_fkey"
    FOREIGN KEY ("previousOwnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitOwnerHistory" ADD CONSTRAINT "UnitOwnerHistory_newOwnerId_fkey"
    FOREIGN KEY ("newOwnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
