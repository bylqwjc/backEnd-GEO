CREATE TABLE `CreditCost` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `amount` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `description` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE INDEX `CreditCost_code_key` (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `CreditCost` (`id`, `code`, `name`, `amount`, `description`, `updatedAt`) VALUES
  ('credit-cost-check', 'CHECK', '检查', 10, '创建基线检查', CURRENT_TIMESTAMP(3)),
  ('credit-cost-retest', 'RETEST', '复查', 10, '再次运行检查', CURRENT_TIMESTAMP(3)),
  ('credit-cost-article', 'ARTICLE', '生成文章', 5, '生成优化文章草稿', CURRENT_TIMESTAMP(3));
