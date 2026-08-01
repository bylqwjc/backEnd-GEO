-- CreateTable
CREATE TABLE `CrawlRun` (
    `id` VARCHAR(30) NOT NULL,
    `brandId` VARCHAR(30) NOT NULL,
    `status` ENUM('QUEUED', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'QUEUED',
    `requestedUrl` VARCHAR(1000) NOT NULL,
    `maxPages` INTEGER NOT NULL DEFAULT 20,
    `discoveredPages` INTEGER NOT NULL DEFAULT 0,
    `completedPages` INTEGER NOT NULL DEFAULT 0,
    `failedPages` INTEGER NOT NULL DEFAULT 0,
    `errorMessage` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,

    INDEX `CrawlRun_brandId_createdAt_idx`(`brandId`, `createdAt`),
    INDEX `CrawlRun_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CrawlRun` ADD CONSTRAINT `CrawlRun_brandId_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
