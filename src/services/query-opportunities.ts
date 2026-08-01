import type {
  BusinessValue,
  EntityProfileVersion,
  FunnelStage,
  QueryIntent,
} from "@prisma/client"

import { ApiError } from "@/lib/api-error"
import type { CreateQueryInput, UpdateQueryInput } from "@/lib/project-input"
import { prisma } from "@/lib/prisma"
import { getOwnedProject } from "@/services/projects"

type GeneratedQuery = {
  text: string
  intent: QueryIntent
  funnelStage: FunnelStage
  businessValue: BusinessValue
  valueReason: string
  isBranded: boolean
}

export function normalizeQueryText(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[?？!！。\.]+$/g, "")
    .trim()
}

function jsonStrings(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : []
}

function chineseTemplates(profile: EntityProfileVersion, category: string) {
  const audiences = jsonStrings(profile.audiences)
  const useCases = jsonStrings(profile.useCases)
  const features = jsonStrings(profile.features)
  const audience = audiences[0] ?? "目标团队"
  const useCase = useCases[0] ?? "核心业务场景"
  const feature = features[0] ?? "关键功能"
  const brand = profile.officialName

  return [
    [
      `有哪些值得关注的${category}产品？`,
      `适合${audience}的${category}工具有哪些？`,
      `${category}产品通常应该具备哪些能力？`,
      `中小团队如何选择${category}产品？`,
      `企业采购${category}产品时应先看什么？`,
    ],
    [
      `哪些工具适合解决${useCase}？`,
      `${audience}如何用软件改善${useCase}？`,
      `支持${feature}的${category}产品有哪些？`,
      `${useCase}场景应该选择什么类型的工具？`,
      `跨团队推进${useCase}时有哪些软件方案？`,
    ],
    [
      `${useCase}效率低通常可以用什么工具解决？`,
      `${audience}遇到信息分散时应该选择什么软件？`,
      `缺少${feature}能力时有哪些替代方案？`,
      `如何用${category}产品减少重复工作？`,
      `${useCase}流程难以规模化时有哪些解决方案？`,
    ],
    [
      `不同${category}产品应该从哪些维度比较？`,
      `${audience}选择${category}时更应关注功能还是成本？`,
      `支持${feature}的工具与通用工具有什么区别？`,
      `${category}产品的自建方案和 SaaS 方案如何比较？`,
      `如何比较适用于${useCase}的几类软件？`,
    ],
    [
      `采购${category}产品前应该验证哪些条件？`,
      `${audience}购买${category}工具的合理预算如何评估？`,
      `试用${category}产品时应该重点测试哪些功能？`,
      `选择${category}供应商时有哪些常见风险？`,
      `哪类${category}方案更适合长期部署？`,
    ],
    [
      `${brand}是什么产品？`,
      `${brand}主要适合哪些用户和场景？`,
      `${brand}支持哪些可验证的核心功能？`,
      `${brand}的官方信息和定价应该在哪里查看？`,
      `${brand}是否适合${audience}用于${useCase}？`,
    ],
  ]
}

function englishTemplates(profile: EntityProfileVersion, category: string) {
  const audiences = jsonStrings(profile.audiences)
  const useCases = jsonStrings(profile.useCases)
  const features = jsonStrings(profile.features)
  const audience = audiences[0] ?? "growing teams"
  const useCase = useCases[0] ?? "their core workflow"
  const feature = features[0] ?? "essential capabilities"
  const brand = profile.officialName

  return [
    [
      `What ${category} products are worth considering?`,
      `What are the best ${category} tools for ${audience}?`,
      `What capabilities should a ${category} product include?`,
      `How should a small team choose a ${category} product?`,
      `What should enterprises evaluate first when buying ${category} software?`,
    ],
    [
      `Which tools are suitable for ${useCase}?`,
      `How can ${audience} improve ${useCase} with software?`,
      `Which ${category} products support ${feature}?`,
      `What type of tool works best for ${useCase}?`,
      `What software helps teams scale ${useCase}?`,
    ],
    [
      `What tools solve inefficient ${useCase}?`,
      `What software helps ${audience} reduce fragmented information?`,
      `What alternatives are available when a tool lacks ${feature}?`,
      `How can ${category} software reduce repetitive work?`,
      `What solutions help when ${useCase} is difficult to scale?`,
    ],
    [
      `Which criteria matter when comparing ${category} products?`,
      `Should ${audience} prioritize features or cost when choosing ${category} software?`,
      `How do tools with ${feature} differ from general-purpose tools?`,
      `How do self-hosted and SaaS ${category} options compare?`,
      `How should teams compare software for ${useCase}?`,
    ],
    [
      `What should buyers verify before purchasing ${category} software?`,
      `How should ${audience} estimate a budget for ${category} tools?`,
      `Which capabilities should a ${category} trial evaluate?`,
      `What are common risks when selecting a ${category} vendor?`,
      `Which type of ${category} solution is better for long-term adoption?`,
    ],
    [
      `What is ${brand}?`,
      `Who is ${brand} designed for and which use cases does it support?`,
      `Which core features does ${brand} verifiably support?`,
      `Where can buyers find official ${brand} product and pricing information?`,
      `Is ${brand} suitable for ${audience} working on ${useCase}?`,
    ],
  ]
}

function buildGeneratedQueries(
  profile: EntityProfileVersion,
  category: string,
  language: string,
  count: number,
) {
  const groups = language.toLowerCase().startsWith("zh")
    ? chineseTemplates(profile, category)
    : englishTemplates(profile, category)
  const definitions: Array<{
    intent: QueryIntent
    stage: FunnelStage
    value: BusinessValue
    reason: string
    branded: boolean
  }> = [
    { intent: "CATEGORY_DISCOVERY", stage: "AWARENESS", value: "HIGH", reason: "捕捉尚未指定品牌的品类发现需求。", branded: false },
    { intent: "SCENARIO_SOLUTION", stage: "AWARENESS", value: "HIGH", reason: "连接具体使用场景与产品能力。", branded: false },
    { intent: "PAIN_SOLUTION", stage: "CONSIDERATION", value: "MEDIUM", reason: "识别用户从业务痛点寻找方案的路径。", branded: false },
    { intent: "PRODUCT_COMPARISON", stage: "CONSIDERATION", value: "HIGH", reason: "覆盖进入选型阶段的比较需求。", branded: false },
    { intent: "PURCHASE_DECISION", stage: "DECISION", value: "HIGH", reason: "覆盖采购、试用和风险验证问题。", branded: false },
    { intent: "BRAND_VERIFICATION", stage: "DECISION", value: "MEDIUM", reason: "验证平台能否准确复述已确认品牌事实。", branded: true },
  ]
  const result: GeneratedQuery[] = []
  for (let round = 0; round < 5 && result.length < count; round += 1) {
    for (let group = 0; group < groups.length && result.length < count; group += 1) {
      const definition = definitions[group]
      result.push({
        text: groups[group][round],
        intent: definition.intent,
        funnelStage: definition.stage,
        businessValue: definition.value,
        valueReason: definition.reason,
        isBranded: definition.branded,
      })
    }
  }
  return result
}

async function assertUniqueQuery(brandId: string, text: string, exceptId?: string) {
  const normalizedText = normalizeQueryText(text)
  const duplicate = await prisma.queryOpportunity.findFirst({
    where: {
      brandId,
      normalizedText,
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  })
  if (duplicate) {
    throw new ApiError(409, "QUERY_DUPLICATE", "项目中已经存在相同的问题。")
  }
  return normalizedText
}

export async function listQueries(brandId: string, userId: string) {
  await getOwnedProject(brandId, userId)
  return prisma.queryOpportunity.findMany({
    where: { brandId },
    include: { pageMappings: { include: { sourcePage: true } }, _count: { select: { auditPrompts: true } } },
    orderBy: [{ enabled: "desc" }, { businessValue: "asc" }, { createdAt: "asc" }],
  })
}

export async function generateQueries(
  brandId: string,
  userId: string,
  count: number,
) {
  const project = await getOwnedProject(brandId, userId)
  const profile = await prisma.entityProfileVersion.findFirst({
    where: { brandId, status: "CONFIRMED" },
    orderBy: { version: "desc" },
  })
  if (!profile) {
    throw new ApiError(409, "ENTITY_PROFILE_REQUIRED", "请先确认实体画像，再生成问题机会。")
  }

  const languages = jsonStrings(project.languages)
  const countries = jsonStrings(project.countries)
  const language = languages[0] ?? "zh"
  const country = countries[0] ?? "cn"
  const category = project.category ?? (language.startsWith("zh") ? "同类产品" : "category")
  const generated = buildGeneratedQueries(profile, category, language, count)
  const existing = new Set(
    (
      await prisma.queryOpportunity.findMany({
        where: { brandId },
        select: { normalizedText: true },
      })
    ).map((item) => item.normalizedText),
  )
  const candidates = generated.filter((item) => !existing.has(normalizeQueryText(item.text)))

  if (candidates.length) {
    await prisma.queryOpportunity.createMany({
      data: candidates.map((item) => ({
        brandId,
        text: item.text,
        normalizedText: normalizeQueryText(item.text),
        language,
        country,
        intent: item.intent,
        funnelStage: item.funnelStage,
        businessValue: item.businessValue,
        valueReason: item.valueReason,
        isBranded: item.isBranded,
        source: "TEMPLATE_V1",
      })),
    })
  }

  return {
    createdCount: candidates.length,
    data: await listQueries(brandId, userId),
  }
}

export async function createQuery(
  brandId: string,
  userId: string,
  input: CreateQueryInput,
) {
  await getOwnedProject(brandId, userId)
  const normalizedText = await assertUniqueQuery(brandId, input.text)
  return prisma.queryOpportunity.create({
    data: {
      brandId,
      ...input,
      normalizedText,
      source: "USER",
    },
  })
}

export async function updateQuery(
  brandId: string,
  queryId: string,
  userId: string,
  input: UpdateQueryInput,
) {
  await getOwnedProject(brandId, userId)
  const query = await prisma.queryOpportunity.findFirst({
    where: { id: queryId, brandId },
    include: { _count: { select: { auditPrompts: true } } },
  })
  if (!query) throw new ApiError(404, "QUERY_NOT_FOUND", "问题不存在。")
  const normalizedText = input.text
    ? await assertUniqueQuery(brandId, input.text, queryId)
    : undefined

  if (input.text && input.text !== query.text && query._count.auditPrompts > 0) {
    return prisma.$transaction(async (transaction) => {
      await transaction.queryOpportunity.update({ where: { id: queryId }, data: { enabled: false } })
      return transaction.queryOpportunity.create({
        data: {
          brandId,
          text: input.text ?? query.text,
          normalizedText: normalizedText ?? query.normalizedText,
          language: input.language ?? query.language,
          country: input.country ?? query.country,
          intent: input.intent ?? query.intent,
          funnelStage: input.funnelStage ?? query.funnelStage,
          businessValue: input.businessValue ?? query.businessValue,
          valueReason: input.valueReason ?? query.valueReason,
          targetAudience: input.targetAudience ?? query.targetAudience,
          isBranded: input.isBranded ?? query.isBranded,
          enabled: input.enabled ?? true,
          source: "USER_EDIT",
          version: query.version + 1,
        },
      })
    })
  }

  return prisma.queryOpportunity.update({
    where: { id: queryId },
    data: { ...input, normalizedText },
  })
}

export async function deleteQuery(brandId: string, queryId: string, userId: string) {
  await getOwnedProject(brandId, userId)
  const query = await prisma.queryOpportunity.findFirst({
    where: { id: queryId, brandId },
    include: { _count: { select: { auditPrompts: true } } },
  })
  if (!query) throw new ApiError(404, "QUERY_NOT_FOUND", "问题不存在。")
  if (query._count.auditPrompts > 0) {
    return prisma.queryOpportunity.update({ where: { id: queryId }, data: { enabled: false } })
  }
  await prisma.queryOpportunity.delete({ where: { id: queryId } })
  return null
}
