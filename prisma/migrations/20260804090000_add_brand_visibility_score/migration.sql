-- AlterTable
ALTER TABLE `ResponseAnalysisVersion`
    ADD COLUMN `visibilityScore` INTEGER NULL,
    ADD COLUMN `visibilityLevel` VARCHAR(30) NULL,
    ADD COLUMN `scoreBreakdown` JSON NULL,
    ADD COLUMN `scoreVersion` VARCHAR(50) NULL;
