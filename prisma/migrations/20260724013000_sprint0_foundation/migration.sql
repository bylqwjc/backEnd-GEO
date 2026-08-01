-- AlterTable
ALTER TABLE `User` ADD COLUMN `role` ENUM('CUSTOMER', 'ADMIN') NOT NULL DEFAULT 'CUSTOMER';

-- AlterTable
ALTER TABLE `Brand` ADD COLUMN `archivedAt` DATETIME(3) NULL,
    ADD COLUMN `audience` TEXT NULL,
    ADD COLUMN `category` VARCHAR(191) NULL,
    ADD COLUMN `conversionGoal` VARCHAR(100) NULL,
    ADD COLUMN `countries` JSON NULL,
    ADD COLUMN `languages` JSON NULL,
    ADD COLUMN `market` VARCHAR(30) NULL,
    ADD COLUMN `status` ENUM('CONFIGURING', 'READY', 'RUNNING', 'OPTIMIZING', 'RETEST_READY', 'ARCHIVED') NOT NULL DEFAULT 'CONFIGURING';

-- AlterTable
ALTER TABLE `Audit` ADD COLUMN `actualCredits` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `baselineAuditId` VARCHAR(30) NULL,
    ADD COLUMN `completedTasks` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `configurationSnapshot` JSON NULL,
    ADD COLUMN `entityProfileVersionId` VARCHAR(30) NULL,
    ADD COLUMN `failedTasks` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `idempotencyKey` VARCHAR(191) NULL,
    ADD COLUMN `metricsVersion` VARCHAR(30) NOT NULL DEFAULT 'v1',
    ADD COLUMN `reservedCredits` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `runType` ENUM('BASELINE', 'RETEST') NOT NULL DEFAULT 'BASELINE',
    ADD COLUMN `startedAt` DATETIME(3) NULL,
    ADD COLUMN `totalTasks` INTEGER NOT NULL DEFAULT 0,
    MODIFY `status` ENUM('DRAFT', 'QUEUED', 'RUNNING', 'WAITING_MANUAL', 'ANALYZING', 'PARTIAL', 'COMPLETED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'QUEUED';

-- AlterTable
ALTER TABLE `AuditPrompt` ADD COLUMN `queryOpportunityId` VARCHAR(30) NULL,
    ADD COLUMN `snapshot` JSON NULL;

-- AlterTable
ALTER TABLE `AuditEngine` DROP PRIMARY KEY,
    MODIFY `engine` ENUM('CHATGPT', 'PERPLEXITY', 'GEMINI', 'DEEPSEEK', 'DOUBAO', 'YUANBAO') NOT NULL,
    ADD PRIMARY KEY (`auditId`, `engine`);

-- AlterTable
ALTER TABLE `Answer` ADD COLUMN `collectionMethod` ENUM('API', 'MANUAL', 'IMPORT') NOT NULL DEFAULT 'API',
    ADD COLUMN `country` VARCHAR(20) NULL,
    ADD COLUMN `detectionTaskId` VARCHAR(30) NULL,
    ADD COLUMN `language` VARCHAR(20) NULL,
    ADD COLUMN `loggedIn` BOOLEAN NULL,
    ADD COLUMN `revisionOfId` VARCHAR(30) NULL,
    ADD COLUMN `sampledAt` DATETIME(3) NULL,
    ADD COLUMN `searchEnabled` BOOLEAN NOT NULL DEFAULT false,
    MODIFY `engine` ENUM('CHATGPT', 'PERPLEXITY', 'GEMINI', 'DEEPSEEK', 'DOUBAO', 'YUANBAO') NOT NULL;

-- CreateTable
CREATE TABLE `EntityProfileVersion` (
    `id` VARCHAR(30) NOT NULL,
    `brandId` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL,
    `status` ENUM('DRAFT', 'CONFIRMED') NOT NULL DEFAULT 'DRAFT',
    `officialName` VARCHAR(191) NOT NULL,
    `companyName` VARCHAR(191) NULL,
    `aliases` JSON NOT NULL,
    `definition` TEXT NULL,
    `audiences` JSON NULL,
    `useCases` JSON NULL,
    `features` JSON NULL,
    `supported` JSON NULL,
    `pricing` JSON NULL,
    `verifiedFacts` JSON NULL,
    `evidence` JSON NULL,
    `confirmedById` VARCHAR(30) NULL,
    `confirmedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `EntityProfileVersion_brandId_status_idx`(`brandId`, `status`),
    UNIQUE INDEX `EntityProfileVersion_brandId_version_key`(`brandId`, `version`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SourcePage` (
    `id` VARCHAR(30) NOT NULL,
    `brandId` VARCHAR(30) NOT NULL,
    `canonicalUrl` VARCHAR(1000) NOT NULL,
    `canonicalHash` CHAR(64) NOT NULL,
    `originalUrl` VARCHAR(1000) NOT NULL,
    `pageType` VARCHAR(50) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SourcePage_brandId_pageType_idx`(`brandId`, `pageType`),
    UNIQUE INDEX `SourcePage_brandId_canonicalHash_key`(`brandId`, `canonicalHash`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PageSnapshot` (
    `id` VARCHAR(30) NOT NULL,
    `sourcePageId` VARCHAR(30) NOT NULL,
    `statusCode` INTEGER NULL,
    `finalUrl` VARCHAR(1000) NULL,
    `responseTimeMs` INTEGER NULL,
    `contentType` VARCHAR(191) NULL,
    `title` TEXT NULL,
    `description` TEXT NULL,
    `h1` TEXT NULL,
    `body` LONGTEXT NULL,
    `structuredData` JSON NULL,
    `canonical` VARCHAR(1000) NULL,
    `robots` JSON NULL,
    `language` VARCHAR(20) NULL,
    `internalLinks` JSON NULL,
    `contentFingerprint` CHAR(64) NULL,
    `truncated` BOOLEAN NOT NULL DEFAULT false,
    `errorCode` VARCHAR(100) NULL,
    `errorMessage` TEXT NULL,
    `crawledAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PageSnapshot_sourcePageId_crawledAt_idx`(`sourcePageId`, `crawledAt`),
    INDEX `PageSnapshot_contentFingerprint_idx`(`contentFingerprint`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QueryOpportunity` (
    `id` VARCHAR(30) NOT NULL,
    `brandId` VARCHAR(30) NOT NULL,
    `text` TEXT NOT NULL,
    `normalizedText` VARCHAR(1000) NOT NULL,
    `language` VARCHAR(20) NOT NULL,
    `country` VARCHAR(20) NOT NULL,
    `intent` ENUM('CATEGORY_DISCOVERY', 'SCENARIO_SOLUTION', 'PAIN_SOLUTION', 'PRODUCT_COMPARISON', 'PURCHASE_DECISION', 'BRAND_VERIFICATION') NOT NULL,
    `funnelStage` ENUM('AWARENESS', 'CONSIDERATION', 'DECISION') NOT NULL,
    `businessValue` ENUM('HIGH', 'MEDIUM', 'LOW') NOT NULL,
    `valueReason` TEXT NULL,
    `targetAudience` VARCHAR(500) NULL,
    `isBranded` BOOLEAN NOT NULL DEFAULT false,
    `source` VARCHAR(30) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `version` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `QueryOpportunity_brandId_enabled_idx`(`brandId`, `enabled`),
    INDEX `QueryOpportunity_brandId_intent_businessValue_idx`(`brandId`, `intent`, `businessValue`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QueryPageMapping` (
    `id` VARCHAR(30) NOT NULL,
    `queryId` VARCHAR(30) NOT NULL,
    `sourcePageId` VARCHAR(30) NULL,
    `matchType` ENUM('PRIMARY', 'SECONDARY', 'MISSING') NOT NULL,
    `relevance` DOUBLE NULL,
    `missingInformation` JSON NULL,
    `analysisVersion` VARCHAR(50) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `QueryPageMapping_sourcePageId_idx`(`sourcePageId`),
    UNIQUE INDEX `QueryPageMapping_queryId_sourcePageId_analysisVersion_key`(`queryId`, `sourcePageId`, `analysisVersion`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DetectionTask` (
    `id` VARCHAR(30) NOT NULL,
    `auditId` VARCHAR(30) NOT NULL,
    `promptId` VARCHAR(30) NOT NULL,
    `engine` ENUM('CHATGPT', 'PERPLEXITY', 'GEMINI', 'DEEPSEEK', 'DOUBAO', 'YUANBAO') NOT NULL,
    `platformProduct` VARCHAR(191) NULL,
    `collectionMethod` ENUM('API', 'MANUAL', 'IMPORT') NOT NULL,
    `country` VARCHAR(20) NOT NULL,
    `language` VARCHAR(20) NOT NULL,
    `searchEnabled` BOOLEAN NOT NULL DEFAULT false,
    `sampleIndex` INTEGER NOT NULL DEFAULT 0,
    `status` ENUM('QUEUED', 'RUNNING', 'WAITING_MANUAL', 'RETRYING', 'COLLECTED', 'ANALYZING', 'ANALYZED', 'REFUSED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'QUEUED',
    `attemptCount` INTEGER NOT NULL DEFAULT 0,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `errorCode` VARCHAR(100) NULL,
    `errorMessage` TEXT NULL,
    `claimedById` VARCHAR(30) NULL,
    `claimedAt` DATETIME(3) NULL,
    `claimExpiresAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,

    UNIQUE INDEX `DetectionTask_idempotencyKey_key`(`idempotencyKey`),
    INDEX `DetectionTask_auditId_status_idx`(`auditId`, `status`),
    INDEX `DetectionTask_status_engine_createdAt_idx`(`status`, `engine`, `createdAt`),
    INDEX `DetectionTask_claimedById_claimExpiresAt_idx`(`claimedById`, `claimExpiresAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Citation` (
    `id` VARCHAR(30) NOT NULL,
    `answerId` VARCHAR(30) NOT NULL,
    `originalUrl` VARCHAR(1500) NOT NULL,
    `normalizedUrl` VARCHAR(1500) NOT NULL,
    `domain` VARCHAR(191) NOT NULL,
    `title` TEXT NULL,
    `position` INTEGER NULL,
    `official` BOOLEAN NOT NULL DEFAULT true,
    `isOwnedDomain` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Citation_answerId_position_idx`(`answerId`, `position`),
    INDEX `Citation_domain_idx`(`domain`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ResponseAnalysisVersion` (
    `id` VARCHAR(30) NOT NULL,
    `answerId` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL,
    `targetMentioned` BOOLEAN NOT NULL,
    `targetRecommended` BOOLEAN NOT NULL,
    `targetPosition` INTEGER NULL,
    `sentiment` VARCHAR(30) NULL,
    `factRisk` BOOLEAN NOT NULL DEFAULT false,
    `evidenceQuotes` JSON NOT NULL,
    `confidence` DOUBLE NOT NULL,
    `ruleVersion` VARCHAR(50) NOT NULL,
    `modelVersion` VARCHAR(100) NULL,
    `reviewStatus` ENUM('AUTO_ACCEPTED', 'PENDING_REVIEW', 'REVIEWED') NOT NULL DEFAULT 'AUTO_ACCEPTED',
    `reviewedById` VARCHAR(30) NULL,
    `reviewReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewedAt` DATETIME(3) NULL,

    INDEX `ResponseAnalysisVersion_reviewStatus_createdAt_idx`(`reviewStatus`, `createdAt`),
    UNIQUE INDEX `ResponseAnalysisVersion_answerId_version_key`(`answerId`, `version`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditIssue` (
    `id` VARCHAR(30) NOT NULL,
    `brandId` VARCHAR(30) NOT NULL,
    `snapshotId` VARCHAR(30) NULL,
    `ruleCode` VARCHAR(10) NOT NULL,
    `ruleVersion` VARCHAR(30) NOT NULL,
    `layer` ENUM('DISCOVERABILITY', 'UNDERSTANDABILITY', 'RECALLABILITY', 'CITABILITY') NOT NULL,
    `severity` ENUM('BLOCKER', 'HIGH', 'MEDIUM', 'LOW') NOT NULL,
    `status` ENUM('OPEN', 'RESOLVED', 'DISMISSED') NOT NULL DEFAULT 'OPEN',
    `title` VARCHAR(255) NOT NULL,
    `evidence` JSON NOT NULL,
    `affectedUrls` JSON NOT NULL,
    `affectedQueryIds` JSON NULL,
    `recommendation` TEXT NOT NULL,
    `detectionMethod` VARCHAR(30) NOT NULL,
    `firstDetectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastVerifiedAt` DATETIME(3) NULL,

    INDEX `AuditIssue_brandId_status_severity_idx`(`brandId`, `status`, `severity`),
    INDEX `AuditIssue_snapshotId_idx`(`snapshotId`),
    INDEX `AuditIssue_ruleCode_ruleVersion_idx`(`ruleCode`, `ruleVersion`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OptimizationTask` (
    `id` VARCHAR(30) NOT NULL,
    `brandId` VARCHAR(30) NOT NULL,
    `sourceAuditId` VARCHAR(30) NULL,
    `mergeFingerprint` CHAR(64) NOT NULL,
    `type` ENUM('TECHNICAL', 'ENTITY', 'CONTENT', 'STRUCTURED_DATA', 'TRUST', 'EXTERNAL_SOURCE') NOT NULL,
    `priority` ENUM('BLOCKER', 'HIGH', 'MEDIUM', 'LOW') NOT NULL,
    `status` ENUM('TODO', 'IN_PROGRESS', 'BLOCKED', 'READY_TO_VERIFY', 'VERIFIED', 'REJECTED', 'DISMISSED') NOT NULL DEFAULT 'TODO',
    `title` VARCHAR(255) NOT NULL,
    `targetUrl` VARCHAR(1000) NULL,
    `suggestedUrl` VARCHAR(1000) NULL,
    `currentProblem` TEXT NOT NULL,
    `action` TEXT NOT NULL,
    `suggestedPosition` VARCHAR(255) NULL,
    `contentRequirements` JSON NULL,
    `prohibitedClaims` JSON NULL,
    `acceptanceChecklist` JSON NOT NULL,
    `expectedMetrics` JSON NULL,
    `assignee` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `dismissReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `OptimizationTask_brandId_status_priority_idx`(`brandId`, `status`, `priority`),
    INDEX `OptimizationTask_sourceAuditId_idx`(`sourceAuditId`),
    UNIQUE INDEX `OptimizationTask_brandId_mergeFingerprint_key`(`brandId`, `mergeFingerprint`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TaskEvidence` (
    `id` VARCHAR(30) NOT NULL,
    `taskId` VARCHAR(30) NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `sourceId` VARCHAR(30) NULL,
    `sourceUrl` VARCHAR(1000) NULL,
    `quote` TEXT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TaskEvidence_taskId_type_idx`(`taskId`, `type`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TaskVerification` (
    `id` VARCHAR(30) NOT NULL,
    `taskId` VARCHAR(30) NOT NULL,
    `submittedUrl` VARCHAR(1000) NOT NULL,
    `submittedNote` TEXT NULL,
    `completedAt` DATETIME(3) NULL,
    `releaseReference` VARCHAR(1000) NULL,
    `beforeSnapshotId` VARCHAR(30) NULL,
    `afterSnapshotId` VARCHAR(30) NULL,
    `checkResults` JSON NULL,
    `status` ENUM('PENDING', 'VERIFIED', 'REJECTED', 'NEEDS_MANUAL') NOT NULL DEFAULT 'PENDING',
    `verifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TaskVerification_taskId_createdAt_idx`(`taskId`, `createdAt`),
    INDEX `TaskVerification_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RetestComparison` (
    `id` VARCHAR(30) NOT NULL,
    `brandId` VARCHAR(30) NOT NULL,
    `baselineAuditId` VARCHAR(30) NOT NULL,
    `retestAuditId` VARCHAR(30) NOT NULL,
    `outcome` ENUM('IMPROVED', 'NO_SIGNIFICANT_CHANGE', 'DECLINED', 'NOT_COMPARABLE') NOT NULL,
    `comparableSampleCount` INTEGER NOT NULL,
    `excludedSampleCount` INTEGER NOT NULL DEFAULT 0,
    `metrics` JSON NOT NULL,
    `exclusionReasons` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RetestComparison_brandId_createdAt_idx`(`brandId`, `createdAt`),
    UNIQUE INDEX `RetestComparison_baselineAuditId_retestAuditId_key`(`baselineAuditId`, `retestAuditId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Subscription` (
    `id` VARCHAR(30) NOT NULL,
    `userId` VARCHAR(30) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `status` ENUM('ACTIVE', 'EXPIRED', 'FROZEN') NOT NULL DEFAULT 'ACTIVE',
    `totalCredits` INTEGER NOT NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdById` VARCHAR(30) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Subscription_userId_status_expiresAt_idx`(`userId`, `status`, `expiresAt`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CreditLedger` (
    `id` VARCHAR(30) NOT NULL,
    `userId` VARCHAR(30) NOT NULL,
    `auditId` VARCHAR(30) NULL,
    `type` ENUM('GRANT', 'RESERVE', 'CONSUME', 'RELEASE', 'ADJUST') NOT NULL,
    `amount` INTEGER NOT NULL,
    `balanceAfter` INTEGER NOT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `reason` TEXT NULL,
    `createdById` VARCHAR(30) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CreditLedger_idempotencyKey_key`(`idempotencyKey`),
    INDEX `CreditLedger_userId_createdAt_idx`(`userId`, `createdAt`),
    INDEX `CreditLedger_auditId_idx`(`auditId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReportVersion` (
    `id` VARCHAR(30) NOT NULL,
    `auditId` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL,
    `status` ENUM('PROCESSING', 'PARTIAL', 'COMPLETED', 'REANALYZING') NOT NULL DEFAULT 'PROCESSING',
    `payload` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,

    INDEX `ReportVersion_status_createdAt_idx`(`status`, `createdAt`),
    UNIQUE INDEX `ReportVersion_auditId_version_key`(`auditId`, `version`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AdminAuditLog` (
    `id` VARCHAR(30) NOT NULL,
    `actorId` VARCHAR(30) NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `entityType` VARCHAR(100) NOT NULL,
    `entityId` VARCHAR(30) NULL,
    `reason` TEXT NULL,
    `beforeValue` JSON NULL,
    `afterValue` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AdminAuditLog_actorId_createdAt_idx`(`actorId`, `createdAt`),
    INDEX `AdminAuditLog_entityType_entityId_idx`(`entityType`, `entityId`),
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Brand_userId_status_idx` ON `Brand`(`userId`, `status`);

-- CreateIndex
CREATE UNIQUE INDEX `Audit_idempotencyKey_key` ON `Audit`(`idempotencyKey`);

-- CreateIndex
CREATE INDEX `Audit_baselineAuditId_idx` ON `Audit`(`baselineAuditId`);

-- CreateIndex
CREATE INDEX `AuditPrompt_queryOpportunityId_idx` ON `AuditPrompt`(`queryOpportunityId`);

-- CreateIndex
CREATE INDEX `Answer_detectionTaskId_idx` ON `Answer`(`detectionTaskId`);

-- CreateIndex
CREATE INDEX `Answer_revisionOfId_idx` ON `Answer`(`revisionOfId`);

-- AddForeignKey
ALTER TABLE `EntityProfileVersion` ADD CONSTRAINT `EntityProfileVersion_brandId_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SourcePage` ADD CONSTRAINT `SourcePage_brandId_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PageSnapshot` ADD CONSTRAINT `PageSnapshot_sourcePageId_fkey` FOREIGN KEY (`sourcePageId`) REFERENCES `SourcePage`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QueryOpportunity` ADD CONSTRAINT `QueryOpportunity_brandId_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QueryPageMapping` ADD CONSTRAINT `QueryPageMapping_queryId_fkey` FOREIGN KEY (`queryId`) REFERENCES `QueryOpportunity`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QueryPageMapping` ADD CONSTRAINT `QueryPageMapping_sourcePageId_fkey` FOREIGN KEY (`sourcePageId`) REFERENCES `SourcePage`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Audit` ADD CONSTRAINT `Audit_entityProfileVersionId_fkey` FOREIGN KEY (`entityProfileVersionId`) REFERENCES `EntityProfileVersion`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Audit` ADD CONSTRAINT `Audit_baselineAuditId_fkey` FOREIGN KEY (`baselineAuditId`) REFERENCES `Audit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditPrompt` ADD CONSTRAINT `AuditPrompt_queryOpportunityId_fkey` FOREIGN KEY (`queryOpportunityId`) REFERENCES `QueryOpportunity`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DetectionTask` ADD CONSTRAINT `DetectionTask_auditId_fkey` FOREIGN KEY (`auditId`) REFERENCES `Audit`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DetectionTask` ADD CONSTRAINT `DetectionTask_promptId_fkey` FOREIGN KEY (`promptId`) REFERENCES `AuditPrompt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Answer` ADD CONSTRAINT `Answer_detectionTaskId_fkey` FOREIGN KEY (`detectionTaskId`) REFERENCES `DetectionTask`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Answer` ADD CONSTRAINT `Answer_revisionOfId_fkey` FOREIGN KEY (`revisionOfId`) REFERENCES `Answer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Citation` ADD CONSTRAINT `Citation_answerId_fkey` FOREIGN KEY (`answerId`) REFERENCES `Answer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ResponseAnalysisVersion` ADD CONSTRAINT `ResponseAnalysisVersion_answerId_fkey` FOREIGN KEY (`answerId`) REFERENCES `Answer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditIssue` ADD CONSTRAINT `AuditIssue_brandId_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditIssue` ADD CONSTRAINT `AuditIssue_snapshotId_fkey` FOREIGN KEY (`snapshotId`) REFERENCES `PageSnapshot`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OptimizationTask` ADD CONSTRAINT `OptimizationTask_brandId_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OptimizationTask` ADD CONSTRAINT `OptimizationTask_sourceAuditId_fkey` FOREIGN KEY (`sourceAuditId`) REFERENCES `Audit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TaskEvidence` ADD CONSTRAINT `TaskEvidence_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `OptimizationTask`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TaskVerification` ADD CONSTRAINT `TaskVerification_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `OptimizationTask`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RetestComparison` ADD CONSTRAINT `RetestComparison_brandId_fkey` FOREIGN KEY (`brandId`) REFERENCES `Brand`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RetestComparison` ADD CONSTRAINT `RetestComparison_baselineAuditId_fkey` FOREIGN KEY (`baselineAuditId`) REFERENCES `Audit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RetestComparison` ADD CONSTRAINT `RetestComparison_retestAuditId_fkey` FOREIGN KEY (`retestAuditId`) REFERENCES `Audit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Subscription` ADD CONSTRAINT `Subscription_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CreditLedger` ADD CONSTRAINT `CreditLedger_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CreditLedger` ADD CONSTRAINT `CreditLedger_auditId_fkey` FOREIGN KEY (`auditId`) REFERENCES `Audit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReportVersion` ADD CONSTRAINT `ReportVersion_auditId_fkey` FOREIGN KEY (`auditId`) REFERENCES `Audit`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
