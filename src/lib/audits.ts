import { Engine } from "@prisma/client"

import type { CreateAuditInput } from "@/lib/audit-input"
import { prisma } from "@/lib/prisma"

const engineMap = {
  chatgpt: Engine.CHATGPT,
  perplexity: Engine.PERPLEXITY,
  gemini: Engine.GEMINI,
} as const

function normalizeDomain(value: string) {
  const url = new URL(value)
  return url.origin.toLowerCase()
}

export async function createAudit(input: CreateAuditInput, userId: string) {
  const domain = normalizeDomain(input.domain)
  const competitors = [...new Set(input.competitors.map((name) => name.trim()))]
  const engines = [...new Set(input.engines)]
  const responseCount = input.prompts.length * engines.length * input.repeatCount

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

    await transaction.competitor.deleteMany({ where: { brandId: brand.id } })
    if (competitors.length > 0) {
      await transaction.competitor.createMany({
        data: competitors.map((name) => ({ brandId: brand.id, name })),
      })
    }

    return transaction.audit.create({
      data: {
        userId,
        brandId: brand.id,
        country: input.country,
        language: input.language,
        repeatCount: input.repeatCount,
        responseCount,
        prompts: {
          create: input.prompts.map((text, position) => ({ text, position })),
        },
        engines: {
          create: engines.map((engine) => ({ engine: engineMap[engine] })),
        },
      },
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
      answers: { orderBy: { executedAt: "asc" } },
    },
  })
}
