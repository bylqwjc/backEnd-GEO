-- GEO Pulse MariaDB initialization
-- Compatible with MariaDB 10.6+ and the Prisma schema in this project.

CREATE DATABASE IF NOT EXISTS `geo_pulse`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `geo_pulse`;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `User` (
  `id` VARCHAR(30) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `passwordHash` VARCHAR(255) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `User_email_key` (`email`)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Session` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `tokenHash` CHAR(64) NOT NULL,
  `expiresAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `Session_tokenHash_key` (`tokenHash`),
  KEY `Session_userId_idx` (`userId`),
  KEY `Session_expiresAt_idx` (`expiresAt`),
  CONSTRAINT `Session_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `User` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Brand` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `domain` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `Brand_userId_idx` (`userId`),
  UNIQUE KEY `Brand_userId_domain_key` (`userId`, `domain`),
  CONSTRAINT `Brand_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `User` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Competitor` (
  `id` VARCHAR(30) NOT NULL,
  `brandId` VARCHAR(30) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `Competitor_brandId_idx` (`brandId`),
  UNIQUE KEY `Competitor_brandId_name_key` (`brandId`, `name`),
  CONSTRAINT `Competitor_brandId_fkey`
    FOREIGN KEY (`brandId`) REFERENCES `Brand` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Audit` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `brandId` VARCHAR(30) NOT NULL,
  `status` ENUM('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'QUEUED',
  `country` VARCHAR(10) NOT NULL DEFAULT 'us',
  `language` VARCHAR(10) NOT NULL DEFAULT 'en',
  `repeatCount` INTEGER NOT NULL DEFAULT 2,
  `responseCount` INTEGER NOT NULL,
  `errorMessage` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  `completedAt` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `Audit_brandId_createdAt_idx` (`brandId`, `createdAt`),
  KEY `Audit_userId_createdAt_idx` (`userId`, `createdAt`),
  KEY `Audit_status_createdAt_idx` (`status`, `createdAt`),
  CONSTRAINT `Audit_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `User` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Audit_brandId_fkey`
    FOREIGN KEY (`brandId`) REFERENCES `Brand` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `AuditPrompt` (
  `id` VARCHAR(30) NOT NULL,
  `auditId` VARCHAR(30) NOT NULL,
  `text` TEXT NOT NULL,
  `position` INTEGER NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `AuditPrompt_auditId_idx` (`auditId`),
  UNIQUE KEY `AuditPrompt_auditId_position_key` (`auditId`, `position`),
  CONSTRAINT `AuditPrompt_auditId_fkey`
    FOREIGN KEY (`auditId`) REFERENCES `Audit` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `AuditEngine` (
  `auditId` VARCHAR(30) NOT NULL,
  `engine` ENUM('CHATGPT', 'PERPLEXITY', 'GEMINI') NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`auditId`, `engine`),
  CONSTRAINT `AuditEngine_auditId_fkey`
    FOREIGN KEY (`auditId`) REFERENCES `Audit` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Answer` (
  `id` VARCHAR(30) NOT NULL,
  `auditId` VARCHAR(30) NOT NULL,
  `promptId` VARCHAR(30) NOT NULL,
  `engine` ENUM('CHATGPT', 'PERPLEXITY', 'GEMINI') NOT NULL,
  `model` VARCHAR(191) NULL,
  `content` LONGTEXT NOT NULL,
  `citations` JSON NULL,
  `rawResponse` JSON NULL,
  `executedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `Answer_auditId_engine_idx` (`auditId`, `engine`),
  KEY `Answer_promptId_idx` (`promptId`),
  CONSTRAINT `Answer_auditId_fkey`
    FOREIGN KEY (`auditId`) REFERENCES `Audit` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Answer_promptId_fkey`
    FOREIGN KEY (`promptId`) REFERENCES `AuditPrompt` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- Baseline the existing Prisma migration so future migrations remain usable.
CREATE TABLE IF NOT EXISTS `_prisma_migrations` (
  `id` VARCHAR(36) NOT NULL,
  `checksum` VARCHAR(64) NOT NULL,
  `finished_at` DATETIME(3) NULL,
  `migration_name` VARCHAR(255) NOT NULL,
  `logs` TEXT NULL,
  `rolled_back_at` DATETIME(3) NULL,
  `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `applied_steps_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

INSERT INTO `_prisma_migrations` (
  `id`,
  `checksum`,
  `finished_at`,
  `migration_name`,
  `logs`,
  `rolled_back_at`,
  `started_at`,
  `applied_steps_count`
)
SELECT
  UUID(),
  'e0a74c9e59703708322b90bf951cb8dc28399f5ea6d60ee1e04fe1e7998bf062',
  CURRENT_TIMESTAMP(3),
  '20260722000000_initial',
  NULL,
  NULL,
  CURRENT_TIMESTAMP(3),
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM `_prisma_migrations`
  WHERE `migration_name` = '20260722000000_initial'
);
