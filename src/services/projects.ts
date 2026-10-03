import { ProjectStatus } from "@prisma/client"

import type { CreateProjectInput, UpdateProjectInput } from "@/lib/project-input"
import { ApiError } from "@/lib/api-error"
import { prisma } from "@/lib/prisma"

function normalizeWebsiteOrigin(value: string) {
  const url = new URL(value)
  url.username = ""
  url.password = ""
  url.hash = ""
  url.search = ""
  url.pathname = ""
  return url.origin.toLowerCase()
}

function normalizeCompetitors(values: string[] | undefined) {
  if (!values) return undefined
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}

const projectInclude = {
  competitors: { orderBy: { name: "asc" as const } },
  crawlRuns: { orderBy: { createdAt: "desc" as const }, take: 1 },
  entityProfiles: { orderBy: { version: "desc" as const }, take: 1 },
  _count: {
    select: {
      sourcePages: true,
      queryOpportunities: true,
      audits: true,
      optimizationTasks: true,
    },
  },
}

export function listProjects(userId: string, includeArchived = false) {
  return prisma.brand.findMany({
    where: {
      userId,
      ...(includeArchived ? {} : { archivedAt: null }),
    },
    include: projectInclude,
    orderBy: { updatedAt: "desc" },
  })
}

export async function getOwnedProject(id: string, userId: string) {
  const project = await prisma.brand.findFirst({
    where: { id, userId },
    include: projectInclude,
  })
  if (!project) {
    throw new ApiError(404, "PROJECT_NOT_FOUND", "项目不存在。")
  }
  return project
}

export async function createProject(input: CreateProjectInput, userId: string) {
  const domain = normalizeWebsiteOrigin(input.websiteUrl)
  const competitors = normalizeCompetitors(input.competitors) ?? []

  return prisma.brand.create({
    data: {
      userId,
      name: input.name,
      domain,
      description: input.description,
      category: input.category,
      audience: input.audience,
      market: input.market,
      countries: input.countries,
      languages: input.languages,
      conversionGoal: input.conversionGoal,
      competitors: competitors.length
        ? { create: competitors.map((name) => ({ name })) }
        : undefined,
    },
    include: projectInclude,
  })
}

export async function updateProject(
  id: string,
  userId: string,
  input: UpdateProjectInput,
) {
  await getOwnedProject(id, userId)
  const competitors = normalizeCompetitors(input.competitors)

  return prisma.$transaction(async (transaction) => {
    if (competitors) {
      await transaction.competitor.deleteMany({ where: { brandId: id } })
      if (competitors.length) {
        await transaction.competitor.createMany({
          data: competitors.map((name) => ({ brandId: id, name })),
        })
      }
    }

    const archivedAt =
      input.archived === undefined ? undefined : input.archived ? new Date() : null
    return transaction.brand.update({
      where: { id },
      data: {
        name: input.name,
        domain: input.websiteUrl ? normalizeWebsiteOrigin(input.websiteUrl) : undefined,
        description: input.description,
        category: input.category,
        audience: input.audience,
        market: input.market,
        countries: input.countries,
        languages: input.languages,
        conversionGoal: input.conversionGoal,
        archivedAt,
        status:
          input.archived === undefined
            ? undefined
            : input.archived
              ? ProjectStatus.ARCHIVED
              : ProjectStatus.CONFIGURING,
      },
      include: projectInclude,
    })
  })
}

export function archiveProject(id: string, userId: string) {
  return updateProject(id, userId, { archived: true })
}

export async function getBillingSummary(userId: string) {
  const now = new Date()
  const [subscription, ledger, aggregate, costs] = await Promise.all([
    prisma.subscription.findFirst({
      where: { userId, status: "ACTIVE", startsAt: { lte: now }, expiresAt: { gt: now } },
      orderBy: { expiresAt: "desc" },
    }),
    prisma.creditLedger.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.creditLedger.aggregate({ where: { userId }, _sum: { amount: true } }),
    prisma.creditCost.findMany({ where: { enabled: true }, orderBy: { code: "asc" } }),
  ])

  return {
    subscription,
    balance: aggregate._sum.amount ?? 0,
    ledger,
    costs,
  }
}
