-- AlterTable
ALTER TABLE `PageSnapshot` ADD COLUMN `crawlRunId` VARCHAR(30) NULL;

-- Backfill snapshots created by earlier crawl runs. Manual snapshots are excluded.
UPDATE `PageSnapshot` AS `snapshot`
INNER JOIN `SourcePage` AS `page`
    ON `page`.`id` = `snapshot`.`sourcePageId`
INNER JOIN `CrawlRun` AS `run`
    ON `run`.`brandId` = `page`.`brandId`
    AND `run`.`startedAt` IS NOT NULL
    AND `run`.`completedAt` IS NOT NULL
    AND `snapshot`.`crawledAt` BETWEEN `run`.`startedAt` AND `run`.`completedAt`
SET `snapshot`.`crawlRunId` = `run`.`id`
WHERE `snapshot`.`errorCode` IS NULL
   OR `snapshot`.`errorCode` <> 'MANUAL_ENTRY';

-- CreateIndex
CREATE INDEX `PageSnapshot_crawlRunId_crawledAt_idx`
    ON `PageSnapshot`(`crawlRunId`, `crawledAt`);

-- AddForeignKey
ALTER TABLE `PageSnapshot` ADD CONSTRAINT `PageSnapshot_crawlRunId_fkey`
    FOREIGN KEY (`crawlRunId`) REFERENCES `CrawlRun`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
