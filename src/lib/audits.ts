import { DetectionTaskStatus } from "@prisma/client"

import type { CreateAuditInput } from "@/lib/audit-input"
import { getPlatformDefinition } from "@/domain/platforms"
import { prisma } from "@/lib/prisma"
import { chargeCredits, CREDIT_COSTS } from "@/services/credits"

function normalizeDomain(value: string) {
  const url = new URL(value)
  return url.origin.toLowerCase()
}

export async function createAudit(input: CreateAuditInput, userId: string) {
  const domain = normalizeDomain(input.domain)
  const competitors = [...new Set(input.competitors.map((name) => name.trim()))]
  const platforms = [...new Set(input.engines)].map(getPlatformDefinition)
  const responseCount = input.prompts.length * platforms.length * input.repeatCount

  return prisma.$transaction(async (transaction) => {
    const brand = await transaction.brand.upsert({
      where: { userId_domain: { userId, domain } },
      update: {
        name: input.brand,
        description: input.description || null,
      },
      create: {
        userId,
        name: input.brand,
        domain,
        description: input.description || null,
      },
    })
    const previousAuditCount = await transaction.audit.count({ where: { brandId: brand.id, userId } })
    const creditOperation = previousAuditCount > 0 ? "RETEST" : "CHECK"

    await transaction.competitor.deleteMany({ where: { brandId: brand.id } })
    if (competitors.length > 0) {
      await transaction.competitor.createMany({
        data: competitors.map((name) => ({ brandId: brand.id, name })),
      })
    }

    const audit = await transaction.audit.create({
      data: {
        userId,
        brandId: brand.id,
        country: input.country,
        language: input.language,
        repeatCount: input.repeatCount,
        responseCount,
        totalTasks: responseCount,
        configurationSnapshot: {
          platforms: input.engines,
          country: input.country,
          language: input.language,
          repeatCount: input.repeatCount,
          prompts: input.prompts,
          metricsVersion: "v1",
        },
        prompts: {
          create: input.prompts.map((text, position) => ({
            text,
            position,
            snapshot: { text },
          })),
        },
        engines: {
          create: platforms.map(({ engine }) => ({ engine })),
        },
      },
      include: {
        brand: { include: { competitors: true } },
        prompts: { orderBy: { position: "asc" } },
        engines: true,
      },
    })

    await chargeCredits(transaction, {
      userId,
      amount: creditOperation === "RETEST" ? CREDIT_COSTS.RETEST : CREDIT_COSTS.CHECK,
      operation: creditOperation,
      idempotencyKey: `check:${audit.id}`,
      auditId: audit.id,
    })

    await transaction.detectionTask.createMany({
      data: audit.prompts.flatMap((prompt) =>
        platforms.flatMap((platform) =>
          Array.from({ length: input.repeatCount }, (_, sampleIndex) => ({
            auditId: audit.id,
            promptId: prompt.id,
            engine: platform.engine,
            collectionMethod: platform.defaultCollectionMethod,
            country: input.country,
            language: input.language,
            searchEnabled: false,
            sampleIndex,
            status: DetectionTaskStatus.WAITING_MANUAL,
            idempotencyKey: [
              audit.id,
              prompt.id,
              platform.engine,
              input.country,
              input.language,
              sampleIndex,
            ].join(":"),
          })),
        ),
      ),
    })

    return transaction.audit.update({
      where: { id: audit.id },
      data: { status: "WAITING_MANUAL" },
      include: {
        brand: { include: { competitors: true } },
        prompts: { orderBy: { position: "asc" } },
        engines: true,
      },
    })
  })
}

export function listAudits(userId: string) {
  return prisma.audit.findMany({
    where: { userId },
    take: 50,
    orderBy: { createdAt: "desc" },
    include: {
      brand: true,
      prompts: { orderBy: { position: "asc" } },
      engines: true,
    },
  })
}

export function getAudit(id: string, userId: string) {
  return prisma.audit.findFirst({
    where: { id, userId },
    include: {
      brand: { include: { competitors: true } },
      prompts: { orderBy: { position: "asc" } },
      engines: true,
      detectionTasks: { orderBy: { createdAt: "asc" } },
      answers: { orderBy: { executedAt: "asc" } },
    },
  })
}
