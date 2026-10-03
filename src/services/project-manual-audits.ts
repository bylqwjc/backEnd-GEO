import { randomUUID } from 'node:crypto'

import {
  AuditStatus,
  CollectionMethod,
  DetectionTaskStatus,
  Engine,
  Prisma,
  ProjectStatus,
} from "@prisma/client"

import { getPlatformDefinition } from "@/domain/platforms"
import { enqueueCollection } from "@/jobs/queue"
import { ApiError } from "@/lib/api-error"
import type {
  AddAuditPlatformsInput,
  CreateManualAuditInput,
  SubmitManualAnswerInput,
} from "@/lib/project-input"
import { prisma } from "@/lib/prisma"
import { chargeCredits, CREDIT_COSTS } from "@/services/credits"
import { buildMonitoringPrompt } from "@/platforms/monitoring-prompt"
import { createConfiguredPlatformAdapter } from "@/platforms/register"
import { calculateBrandVisibilityScore } from "@/services/brand-visibility-score"
import { getOwnedProject } from "@/services/projects"

const manualAuditInclude = {
  entityProfileVersion: true,
  detectionTasks: {
    orderBy: { createdAt: "asc" as const },
    include: {
      prompt: { select: { id: true, text: true, position: true } },
      answers: {
        orderBy: { executedAt: "desc" as const },
        take: 1,
        include: {
          analysisVersions: {
            orderBy: { version: "desc" as const },
            take: 1,
          },
        },
      },
    },
  },
} satisfies Prisma.AuditInclude

type ManualAuditRecord = Prisma.AuditGetPayload<{
  include: typeof manualAuditInclude
}>

function scoreCitations(value: Prisma.JsonValue) {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return []
    const url = item.url
    const title = item.title
    if (typeof url !== "string") return []
    return [{
      url,
      title: typeof title === "string" ? title : undefined,
    }]
  })
}

function scoreMatchedFacts(value: Prisma.JsonValue) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return []
  const facts = value.matchedFacts
  return Array.isArray(facts)
    ? facts.filter((fact): fact is string => typeof fact === "string")
    : []
}

function withMonitoringPrompts(audit: ManualAuditRecord) {
  const profile = audit.entityProfileVersion
  const aliases = profile
    ? [
        profile.officialName,
        profile.companyName,
        ...jsonStrings(profile.aliases),
      ].filter((item): item is string => Boolean(item && item.trim()))
    : []

  return {
    ...audit,
    detectionTasks: audit.detectionTasks.map((task) => ({
      ...task,
      monitoringPrompt: buildMonitoringPrompt(task.prompt.text),
      answers: task.answers.map((answer) => ({
        ...answer,
        analysisVersions: answer.analysisVersions.map((analysis) => {
          if (analysis.visibilityScore !== null || !profile) return analysis
          const visibility = calculateBrandVisibilityScore({
            content: answer.content,
            aliases,
            matchedFacts: scoreMatchedFacts(analysis.evidenceQuotes),
            citations: scoreCitations(answer.citations),
          })
          return {
            ...analysis,
            visibilityScore: visibility.total,
            visibilityLevel: visibility.level,
            scoreBreakdown: visibility.breakdown,
            scoreVersion: visibility.version,
          }
        }),
      })),
    })),
  }
}

function jsonStrings(value: unknown) {
  return Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0,
      )
    : []
}

function collectStrings(value: unknown, result: string[] = []) {
  if (typeof value === "string") {
    const text = value.replace(/\s+/g, " ").trim()
    if (text.length >= 2 && text.length <= 300) result.push(text)
    return result
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, result)
    return result
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, result)
  }
  return result
}

function normalized(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim()
}

function factNeedles(value: string) {
  const segments = value
    .split(/[,.!?;:\uFF0C\u3002\uFF01\uFF1F\uFF1B\uFF1A\u3001|\/]/)
    .map((item) => normalized(item))
    .filter((item) => item.length >= 2 && item.length <= 60)
  return segments.length ? segments : [normalized(value).slice(0, 60)]
}

function excerpt(content: string, index: number, length: number) {
  const start = Math.max(0, index - 40)
  const end = Math.min(content.length, index + length + 60)
  return content.slice(start, end).trim()
}

function analyzeManualAnswer(
  content: string,
  profile: {
    officialName: string
    companyName: string | null
    aliases: Prisma.JsonValue
    definition: string | null
    audiences: Prisma.JsonValue | null
    useCases: Prisma.JsonValue | null
    features: Prisma.JsonValue | null
    supported: Prisma.JsonValue | null
    pricing: Prisma.JsonValue | null
    verifiedFacts: Prisma.JsonValue | null
  },
  citations: Array<{ url: string; title?: string }> = [],
) {
  const normalizedContent = normalized(content)
  const aliases = [
    profile.officialName,
    profile.companyName,
    ...jsonStrings(profile.aliases),
  ].filter((item): item is string => Boolean(item && item.trim()))
  const matchedAlias = aliases.find((item) =>
    normalizedContent.includes(normalized(item)),
  )
  const targetMentioned = Boolean(matchedAlias)

  const facts = [
    profile.definition,
    ...collectStrings(profile.audiences),
    ...collectStrings(profile.useCases),
    ...collectStrings(profile.features),
    ...collectStrings(profile.supported),
    ...collectStrings(profile.pricing),
    ...collectStrings(profile.verifiedFacts),
  ].filter((item): item is string => Boolean(item))
  const uniqueFacts = [...new Set(facts)]
  const matchedFacts: string[] = []
  const contradictions: string[] = []
  const negativeCues =
    /\u4e0d\u652f\u6301|\u6ca1\u6709|\u65e0\u6cd5|\u672a\u63d0\u4f9b|\u4e0d\u80fd|does not|doesn't|not support|unavailable|cannot/i

  for (const fact of uniqueFacts) {
    for (const needle of factNeedles(fact)) {
      const index = normalizedContent.indexOf(needle)
      if (index < 0) continue
      matchedFacts.push(fact)
      const context = normalizedContent.slice(
        Math.max(0, index - 24),
        Math.min(normalizedContent.length, index + needle.length + 24),
      )
      if (negativeCues.test(context)) contradictions.push(fact)
      break
    }
  }

  const visibility = calculateBrandVisibilityScore({
    content,
    aliases,
    matchedFacts: [...new Set(matchedFacts)],
    citations,
  })
  const targetRecommended =
    visibility.labels.recommendationLevel === "RECOMMENDED" ||
    visibility.labels.recommendationLevel === "STRONG"


  const mentionIndex = matchedAlias
    ? normalizedContent.indexOf(normalized(matchedAlias))
    : -1
  return {
    targetMentioned,
    targetRecommended,
    sentiment:
      visibility.labels.sentiment === "NONE"
        ? null
        : visibility.labels.sentiment,

    factRisk: contradictions.length > 0,
    confidence: targetMentioned ? 0.95 : 0.9,
    visibilityScore: visibility.total,
    visibilityLevel: visibility.level,
    scoreBreakdown: visibility.breakdown,
    scoreVersion: visibility.version,
    evidenceQuotes: {
      mention:
        mentionIndex >= 0 && matchedAlias
          ? excerpt(content, mentionIndex, matchedAlias.length)
          : null,
      matchedAlias: matchedAlias ?? null,
      matchedFacts: [...new Set(matchedFacts)].slice(0, 20),
      contradictions: [...new Set(contradictions)].slice(0, 20),
      checkedFactCount: uniqueFacts.length,
    },
  }
}

export async function listProjectManualAudits(
  brandId: string,
  userId: string,
) {
  await getOwnedProject(brandId, userId)
  const audits = await prisma.audit.findMany({
    where: { brandId, userId },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: manualAuditInclude,
  })
  return audits.map(withMonitoringPrompts)
}

export async function getProjectManualAudit(
  brandId: string,
  auditId: string,
  userId: string,
) {
  await getOwnedProject(brandId, userId)
  const audit = await prisma.audit.findFirst({
    where: { id: auditId, brandId, userId },
    include: manualAuditInclude,
  })
  if (!audit) {
    throw new ApiError(
      404,
      "AUDIT_NOT_FOUND",
      "\u68c0\u6d4b\u4efb\u52a1\u4e0d\u5b58\u5728\u3002",
    )
  }
  return withMonitoringPrompts(audit)
}

async function enqueueProjectApiTasks(auditId: string) {
  const tasks = await prisma.detectionTask.findMany({
    where: {
      auditId,
      collectionMethod: CollectionMethod.API,
      status: DetectionTaskStatus.QUEUED,
    },
    select: { id: true, idempotencyKey: true },
  })
  let failedTasks = 0

  for (const task of tasks) {
    try {
      await enqueueCollection(
        { detectionTaskId: task.id },
        task.idempotencyKey,
      )
    } catch (error) {
      failedTasks += 1
      console.error('Failed to enqueue platform collection', {
        auditId,
        taskId: task.id,
        error: error instanceof Error ? error.message : String(error),
      })
      await prisma.detectionTask.update({
        where: { id: task.id },
        data: {
          collectionMethod: CollectionMethod.MANUAL,
          status: DetectionTaskStatus.WAITING_MANUAL,
          errorCode: 'QUEUE_UNAVAILABLE',
          errorMessage: 'Automatic collection is unavailable; use manual collection.',
        },
      })
    }
  }

  if (tasks.length > 0 && failedTasks === tasks.length) {
    await prisma.audit.update({
      where: { id: auditId },
      data: { status: AuditStatus.WAITING_MANUAL },
    })
  }
}

export async function createProjectManualAudit(
  brandId: string,
  userId: string,
  input: CreateManualAuditInput,
) {
  const project = await getOwnedProject(brandId, userId)
  if (project.archivedAt) {
    throw new ApiError(
      409,
      "PROJECT_ARCHIVED",
      "\u5f52\u6863\u9879\u76ee\u4e0d\u80fd\u521b\u5efa\u68c0\u6d4b\u3002",
    )
  }

  const [profile, queries] = await Promise.all([
    prisma.entityProfileVersion.findFirst({
      where: { brandId, status: "CONFIRMED" },
      orderBy: { version: "desc" },
    }),
    prisma.queryOpportunity.findMany({
      where: { brandId, enabled: true },
      orderBy: [{ businessValue: "asc" }, { createdAt: "asc" }],
      take: input.count,
    }),
  ])

  if (!profile) {
    throw new ApiError(
      409,
      "ENTITY_PROFILE_REQUIRED",
      "\u8bf7\u5148\u786e\u8ba4\u54c1\u724c\u4e8b\u5b9e\u3002",
    )
  }
  if (!queries.length) {
    throw new ApiError(
      409,
      "QUERIES_REQUIRED",
      "\u8bf7\u5148\u751f\u6210\u5e76\u542f\u7528\u68c0\u6d4b\u95ee\u9898\u3002",
    )
  }
  const platforms = [...new Set(input.platforms)].map(
    getPlatformDefinition,
  )
  const hasApiPlatform = platforms.some(
    (platform) => platform.defaultCollectionMethod === CollectionMethod.API,
  )

  const language = queries[0]?.language ?? "zh"
  const country = queries[0]?.country ?? "cn"
  const previousAuditCount = await prisma.audit.count({ where: { brandId, userId } })
  const creditOperation = previousAuditCount > 0 ? "RETEST" : "CHECK"
  const audit = await prisma.$transaction(async (transaction) => {
    const created = await transaction.audit.create({
      data: {
        userId,
        brandId,
        entityProfileVersionId: profile.id,
        status: hasApiPlatform ? AuditStatus.RUNNING : AuditStatus.WAITING_MANUAL,
        country,
        language,
        repeatCount: 1,
        responseCount: queries.length * platforms.length,
        totalTasks: queries.length * platforms.length,
        startedAt: new Date(),
        configurationSnapshot: {
          mode: hasApiPlatform ? "HYBRID" : "MANUAL",
          platforms: platforms.map((platform) => platform.id),
          queryOpportunityIds: queries.map((query) => query.id),
          entityProfileVersion: profile.version,
        },
        prompts: {
          create: queries.map((query, position) => ({
            queryOpportunityId: query.id,
            text: query.text,
            position,
            snapshot: {
              text: query.text,
              intent: query.intent,
              funnelStage: query.funnelStage,
              businessValue: query.businessValue,
            },
          })),
        },
        engines: {
          create: platforms.map(({ engine }) => ({ engine })),
        },
      },
      include: { prompts: { orderBy: { position: "asc" } } },
    })

    await chargeCredits(transaction, {
      userId,
      amount: creditOperation === "RETEST" ? CREDIT_COSTS.RETEST : CREDIT_COSTS.CHECK,
      operation: creditOperation,
      idempotencyKey: `check:${created.id}`,
      auditId: created.id,
    })

    await transaction.detectionTask.createMany({
      data: created.prompts.flatMap((prompt) =>
        platforms.map((platform) => ({
          auditId: created.id,
          promptId: prompt.id,
          engine: platform.engine,
          platformProduct: platform.label,
          collectionMethod: platform.defaultCollectionMethod,
          country,
          language,
          searchEnabled:
            (platform.engine === Engine.DEEPSEEK ||
              platform.engine === Engine.KIMI ||
              platform.engine === Engine.DOUBAO) &&
            platform.defaultCollectionMethod === CollectionMethod.API,
          sampleIndex: 0,
          status:
            platform.defaultCollectionMethod === CollectionMethod.API
              ? DetectionTaskStatus.QUEUED
              : DetectionTaskStatus.WAITING_MANUAL,
          idempotencyKey: [
            created.id,
            prompt.id,
            platform.engine,
            platform.defaultCollectionMethod.toLowerCase(),
            0,
          ].join(":"),
        })),
      ),
    })
    await transaction.brand.update({
      where: { id: brandId },
      data: { status: ProjectStatus.RUNNING },
    })
    return created
  })

  await enqueueProjectApiTasks(audit.id)
  return getProjectManualAudit(brandId, audit.id, userId)
}

export async function addProjectManualAuditPlatforms(
  brandId: string,
  auditId: string,
  userId: string,
  input: AddAuditPlatformsInput,
) {
  const project = await getOwnedProject(brandId, userId)
  if (project.archivedAt) {
    throw new ApiError(
      409,
      "PROJECT_ARCHIVED",
      "\u5f52\u6863\u9879\u76ee\u4e0d\u80fd\u6dfb\u52a0\u68c0\u6d4b\u5e73\u53f0\u3002",
    )
  }

  const platforms = input.platforms.map(getPlatformDefinition)
  const result = await prisma.$transaction(async (transaction) => {
    const audit = await transaction.audit.findFirst({
      where: { id: auditId, brandId, userId },
      select: {
        id: true,
        status: true,
        country: true,
        language: true,
        configurationSnapshot: true,
        prompts: {
          orderBy: { position: "asc" },
          select: { id: true },
        },
      },
    })
    if (!audit) {
      throw new ApiError(
        404,
        "AUDIT_NOT_FOUND",
        "\u68c0\u6d4b\u4efb\u52a1\u4e0d\u5b58\u5728\u3002",
      )
    }
    if (!audit.prompts.length) {
      throw new ApiError(
        409,
        "AUDIT_PROMPTS_REQUIRED",
        "\u5f53\u524d\u68c0\u6d4b\u6ca1\u6709\u53ef\u7528\u95ee\u9898\u3002",
      )
    }

    await transaction.auditEngine.createMany({
      data: platforms.map((platform) => ({
        auditId,
        engine: platform.engine,
      })),
      skipDuplicates: true,
    })

    const createdTasks = await transaction.detectionTask.createMany({
      data: audit.prompts.flatMap((prompt) =>
        platforms.map((platform) => ({
          auditId,
          promptId: prompt.id,
          engine: platform.engine,
          platformProduct: platform.label,
          collectionMethod: platform.defaultCollectionMethod,
          country: audit.country,
          language: audit.language,
          searchEnabled:
            (platform.engine === Engine.DEEPSEEK ||
              platform.engine === Engine.KIMI ||
              platform.engine === Engine.DOUBAO) &&
            platform.defaultCollectionMethod === CollectionMethod.API,
          sampleIndex: 0,
          status:
            platform.defaultCollectionMethod === CollectionMethod.API
              ? DetectionTaskStatus.QUEUED
              : DetectionTaskStatus.WAITING_MANUAL,
          idempotencyKey: [
            auditId,
            prompt.id,
            platform.engine,
            platform.defaultCollectionMethod.toLowerCase(),
            0,
          ].join(":"),
        })),
      ),
      skipDuplicates: true,
    })
    if (createdTasks.count === 0) {
      return { addedTaskCount: 0 }
    }

    const hasApiPlatform = platforms.some(
      (platform) =>
        platform.defaultCollectionMethod === CollectionMethod.API,
    )
    const configuration: Prisma.JsonObject =
      audit.configurationSnapshot &&
      typeof audit.configurationSnapshot === "object" &&
      !Array.isArray(audit.configurationSnapshot)
        ? audit.configurationSnapshot
        : {}
    const configuredPlatforms = jsonStrings(configuration.platforms)

    await transaction.audit.update({
      where: { id: auditId },
      data: {
        responseCount: { increment: createdTasks.count },
        totalTasks: { increment: createdTasks.count },
        status:
          hasApiPlatform || audit.status === AuditStatus.RUNNING
            ? AuditStatus.RUNNING
            : AuditStatus.WAITING_MANUAL,
        completedAt: null,
        configurationSnapshot: {
          ...configuration,
          mode: hasApiPlatform ? "HYBRID" : (configuration.mode ?? "MANUAL"),
          platforms: [
            ...new Set([...configuredPlatforms, ...input.platforms]),
          ],
        },
      },
    })
    await transaction.brand.update({
      where: { id: brandId },
      data: { status: ProjectStatus.RUNNING },
    })
    return { addedTaskCount: createdTasks.count }
  })

  if (result.addedTaskCount > 0) {
    await enqueueProjectApiTasks(auditId)
  }
  return getProjectManualAudit(brandId, auditId, userId)
}

export async function startProjectAutomaticCollection(
  brandId: string,
  auditId: string,
  userId: string,
  engine: Engine,
) {
  if (
    engine !== Engine.DEEPSEEK &&
    engine !== Engine.KIMI &&
    engine !== Engine.DOUBAO
  ) {
    throw new ApiError(
      400,
      "UNSUPPORTED_AUTOMATIC_COLLECTION_PLATFORM",
      "Automatic collection supports DeepSeek, Kimi, and Doubao only.",
    )
  }
  const project = await getOwnedProject(brandId, userId)
  if (project.archivedAt) {
    throw new ApiError(
      409,
      'PROJECT_ARCHIVED',
      '归档项目不能开始自动检测。',
    )
  }

  const audit = await prisma.audit.findFirst({
    where: { id: auditId, brandId, userId },
    select: { id: true, completedTasks: true, failedTasks: true },
  })
  if (!audit) {
    throw new ApiError(
      404,
      'AUDIT_NOT_FOUND',
      '检测任务不存在。',
    )
  }
  if (!createConfiguredPlatformAdapter(engine)) {
    throw new ApiError(
      409,
      "PLATFORM_API_NOT_CONFIGURED",
      engine + " API is not configured on the server.",
    )
  }

  const tasks = await prisma.detectionTask.findMany({
    where: {
      auditId,
      engine,
      status: {
        in: [
          DetectionTaskStatus.WAITING_MANUAL,
          DetectionTaskStatus.FAILED,
          DetectionTaskStatus.COLLECTED,
          DetectionTaskStatus.ANALYZED,
        ],
      },
    },
    select: { id: true, status: true },
  })
  if (!tasks.length) {
    return getProjectManualAudit(brandId, auditId, userId)
  }

  const runId = randomUUID()
  // Starting a new automatic monitoring run is a billable recheck. The
  // idempotency key is unique per run, so retries of the same request do not
  // charge twice while each intentional run is recorded separately.
  await chargeCredits(prisma, {
    userId,
    amount: CREDIT_COSTS.RETEST,
    operation: "RETEST",
    idempotencyKey: `retest:${auditId}:${engine}:${runId}`,
    auditId,
  })
  const queuedTasks = tasks.map((task, index) => ({
    ...task,
    idempotencyKey: `${task.id}:api:${runId}:${index}`,
  }))
  const completedTaskCount = tasks.filter(
    (task) =>
      task.status === DetectionTaskStatus.COLLECTED ||
      task.status === DetectionTaskStatus.ANALYZED,
  ).length
  const failedTaskCount = tasks.filter(
    (task) => task.status === DetectionTaskStatus.FAILED,
  ).length

  await prisma.$transaction([
    ...queuedTasks.map((task) =>
      prisma.detectionTask.update({
        where: { id: task.id },
        data: {
          collectionMethod: CollectionMethod.API,
          searchEnabled:
            engine === Engine.DEEPSEEK ||
            engine === Engine.KIMI ||
            engine === Engine.DOUBAO,
          status: DetectionTaskStatus.QUEUED,
          idempotencyKey: task.idempotencyKey,
          errorCode: null,
          errorMessage: null,
          startedAt: null,
          completedAt: null,
        },
      }),
    ),
    prisma.audit.update({
      where: { id: auditId },
      data: {
        status: AuditStatus.RUNNING,
        completedTasks: Math.max(
          0,
          audit.completedTasks - completedTaskCount,
        ),
        failedTasks: Math.max(0, audit.failedTasks - failedTaskCount),
        completedAt: null,
      },
    }),
    prisma.brand.update({
      where: { id: brandId },
      data: { status: ProjectStatus.RUNNING },
    }),
  ])

  let queuedCount = 0
  for (const task of queuedTasks) {
    try {
      await enqueueCollection(
        { detectionTaskId: task.id },
        task.idempotencyKey,
      )
      queuedCount += 1
    } catch (error) {
      console.error("Failed to restart automatic collection", {
        engine,
        auditId,
        taskId: task.id,
        error: error instanceof Error ? error.message : String(error),
      })
      await prisma.detectionTask.update({
        where: { id: task.id },
        data: {
          collectionMethod: CollectionMethod.MANUAL,
          status: DetectionTaskStatus.WAITING_MANUAL,
          errorCode: 'QUEUE_UNAVAILABLE',
          errorMessage: 'Automatic collection is unavailable; use manual collection.',
        },
      })
    }
  }

  if (queuedCount === 0) {
    await prisma.audit.update({
      where: { id: auditId },
      data: { status: AuditStatus.WAITING_MANUAL },
    })
  }

  return getProjectManualAudit(brandId, auditId, userId)
}

export function startProjectDoubaoAutomaticCollection(
  brandId: string,
  auditId: string,
  userId: string,
) {
  return startProjectAutomaticCollection(brandId, auditId, userId, Engine.DOUBAO)
}

export async function submitProjectManualAnswer(
  brandId: string,
  auditId: string,
  taskId: string,
  userId: string,
  input: SubmitManualAnswerInput,
) {
  await getOwnedProject(brandId, userId)
  const task = await prisma.detectionTask.findFirst({
    where: {
      id: taskId,
      auditId,
      audit: { brandId, userId },
      collectionMethod: CollectionMethod.MANUAL,
    },
    include: {
      prompt: true,
      audit: { include: { entityProfileVersion: true } },
      answers: { orderBy: { executedAt: "desc" }, take: 1 },
    },
  })
  if (!task) {
    throw new ApiError(
      404,
      "DETECTION_TASK_NOT_FOUND",
      "\u68c0\u6d4b\u95ee\u9898\u4e0d\u5b58\u5728\u3002",
    )
  }
  const profile = task.audit.entityProfileVersion
  if (!profile) {
    throw new ApiError(
      409,
      "ENTITY_PROFILE_REQUIRED",
      "\u5f53\u524d\u68c0\u6d4b\u6ca1\u6709\u7ed1\u5b9a\u54c1\u724c\u4e8b\u5b9e\u3002",
    )
  }

  const analysis = analyzeManualAnswer(input.content, profile)
  const latestAnswer = task.answers[0]
  await prisma.$transaction([
    prisma.answer.create({
      data: {
        auditId,
        promptId: task.promptId,
        detectionTaskId: task.id,
        revisionOfId: latestAnswer?.id,
        engine: task.engine,
        model: `${task.platformProduct ?? task.engine} (manual)`,
        content: input.content,
        collectionMethod: CollectionMethod.MANUAL,
        searchEnabled: false,
        country: task.country,
        language: task.language,
        citations: [],
        rawResponse: {
          source: "manual-paste",
          platformProduct: task.platformProduct,
        },
        sampledAt: new Date(),
        analysisVersions: {
          create: {
            version: 1,
            targetMentioned: analysis.targetMentioned,
            targetRecommended: analysis.targetRecommended,
            targetPosition: null,
            sentiment: analysis.sentiment,
            factRisk: analysis.factRisk,
            evidenceQuotes:
              analysis.evidenceQuotes as Prisma.InputJsonValue,
            confidence: analysis.confidence,
            ruleVersion: "manual-rules-v2",
            modelVersion: null,
            visibilityScore: analysis.visibilityScore,
            visibilityLevel: analysis.visibilityLevel,
            scoreBreakdown:
              analysis.scoreBreakdown as Prisma.InputJsonValue,
            scoreVersion: analysis.scoreVersion,
          },
        },
      },
    }),
    prisma.detectionTask.update({
      where: { id: task.id },
      data: {
        status: DetectionTaskStatus.ANALYZED,
        attemptCount: { increment: 1 },
        startedAt: task.startedAt ?? new Date(),
        completedAt: new Date(),
        errorCode: null,
        errorMessage: null,
      },
    }),
  ])

  const completedTasks = await prisma.detectionTask.count({
    where: { auditId, status: DetectionTaskStatus.ANALYZED },
  })
  const finished = completedTasks >= task.audit.totalTasks
  await prisma.$transaction([
    prisma.audit.update({
      where: { id: auditId },
      data: {
        completedTasks,
        status: finished ? AuditStatus.COMPLETED : AuditStatus.WAITING_MANUAL,
        completedAt: finished ? new Date() : null,
      },
    }),
    prisma.brand.update({
      where: { id: brandId },
      data: {
        status: finished ? ProjectStatus.OPTIMIZING : ProjectStatus.RUNNING,
      },
    }),
  ])

  return getProjectManualAudit(brandId, auditId, userId)
}


export { analyzeManualAnswer }
