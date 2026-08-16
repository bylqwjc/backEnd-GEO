import { UnrecoverableError } from 'bullmq'

import {
  AuditStatus,
  CollectionMethod,
  DetectionTaskStatus,
  Engine,
  Prisma,
} from "@prisma/client"
import type { Job } from "bullmq"

import { collectionJobSchema, type CollectionJob } from "@/jobs/schemas"
import { prisma } from "@/lib/prisma"
import { getPlatformAdapter } from "@/platforms/registry"
import { analyzeManualAnswer } from "@/services/project-manual-audits"

export function effectiveSearchEnabled(engine: Engine, configured: boolean) {
  return engine === Engine.DEEPSEEK || engine === Engine.KIMI || configured
}

export function isRunnableCollectionStatus(status: DetectionTaskStatus) {
  return (
    status === DetectionTaskStatus.QUEUED ||
    status === DetectionTaskStatus.RETRYING
  )
}

export function isRetryableCollectionFailure(
  code: string,
  status: number | null,
) {
  return (
    code === 'DOUBAO_NETWORK_ERROR' ||
    code === 'DOUBAO_EMPTY_RESPONSE' ||
    code === 'DEEPSEEK_NETWORK_ERROR' ||
    code === 'DEEPSEEK_EMPTY_RESPONSE' ||
    code === 'KIMI_NETWORK_ERROR' ||
    code === 'KIMI_EMPTY_RESPONSE' ||
    code === 'KIMI_EMPTY_SEARCH_RESPONSE' ||
    status === 429 ||
    (status !== null && status >= 500)
  )
}

export async function processCollectionJob(job: Job<CollectionJob>) {
  const { detectionTaskId } = collectionJobSchema.parse(job.data)
  const task = await prisma.detectionTask.findUnique({
    where: { id: detectionTaskId },
    include: {
      prompt: true,
      audit: { include: { entityProfileVersion: true } },
      answers: { take: 1 },
    },
  })

  if (!task) throw new Error(`Detection task ${detectionTaskId} does not exist.`)
  if (!isRunnableCollectionStatus(task.status)) {
    return { detectionTaskId, skipped: true }
  }

  if (task.collectionMethod !== CollectionMethod.API) {
    await prisma.detectionTask.update({
      where: { id: task.id },
      data: { status: DetectionTaskStatus.WAITING_MANUAL },
    })
    return { detectionTaskId, waitingManual: true }
  }

  const adapter = getPlatformAdapter(task.engine)
  if (!adapter) {
    await prisma.$transaction([
      prisma.detectionTask.update({
        where: { id: task.id },
        data: {
          collectionMethod: CollectionMethod.MANUAL,
          status: DetectionTaskStatus.WAITING_MANUAL,
          errorCode: "ADAPTER_UNAVAILABLE",
          errorMessage: "No official API adapter is registered; manual collection is required.",
        },
      }),
      prisma.audit.update({
        where: { id: task.auditId },
        data: { status: AuditStatus.WAITING_MANUAL },
      }),
    ])
    return { detectionTaskId, waitingManual: true }
  }

  const searchEnabled = effectiveSearchEnabled(
    task.engine,
    task.searchEnabled,
  )

  const claimed = await prisma.detectionTask.updateMany({
    where: {
      id: task.id,
      status: {
        in: [DetectionTaskStatus.QUEUED, DetectionTaskStatus.RETRYING],
      },
    },
    data: {
      status: DetectionTaskStatus.RUNNING,
      searchEnabled,
      attemptCount: { increment: 1 },
      startedAt: task.startedAt ?? new Date(),
      errorCode: null,
      errorMessage: null,
    },
  })
  if (claimed.count === 0) return { detectionTaskId, skipped: true }
  const result = await adapter
    .run({
      taskId: task.id,
      prompt: task.prompt.text,
      country: task.country,
      language: task.language,
      searchEnabled,
    })
    .catch(async (error: unknown) => {
      const attempts = job.opts.attempts ?? 1
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String(error.code)
          : 'PLATFORM_API_ERROR'
      const status =
        error &&
        typeof error === 'object' &&
        'status' in error &&
        typeof error.status === 'number'
          ? error.status
          : null
      const retryable = isRetryableCollectionFailure(code, status)
      const finalAttempt =
        !retryable || job.attemptsMade + 1 >= attempts
      const message =
        error instanceof Error ? error.message : 'Platform API request failed.'

      await prisma.$transaction(async (transaction) => {
        await transaction.detectionTask.update({
          where: { id: task.id },
          data: {
            collectionMethod: finalAttempt
              ? CollectionMethod.MANUAL
              : CollectionMethod.API,
            status: finalAttempt
              ? DetectionTaskStatus.FAILED
              : DetectionTaskStatus.QUEUED,
            errorCode: code.slice(0, 100),
            errorMessage: message,
            completedAt: finalAttempt ? new Date() : null,
          },
        })
        if (!finalAttempt) return

        const progress = await transaction.audit.update({
          where: { id: task.auditId },
          data: { failedTasks: { increment: 1 } },
          select: {
            completedTasks: true,
            failedTasks: true,
            totalTasks: true,
          },
        })
        const waitingManualTasks = await transaction.detectionTask.count({
          where: {
            auditId: task.auditId,
            collectionMethod: CollectionMethod.MANUAL,
            status: DetectionTaskStatus.WAITING_MANUAL,
          },
        })
        const finished =
          progress.completedTasks + progress.failedTasks >= progress.totalTasks
        await transaction.audit.update({
          where: { id: task.auditId },
          data: {
            status: finished
              ? progress.completedTasks > 0
                ? AuditStatus.PARTIAL
                : AuditStatus.FAILED
              : waitingManualTasks > 0
                ? AuditStatus.WAITING_MANUAL
                : AuditStatus.RUNNING,
            completedAt: finished ? new Date() : null,
          },
        })
      })
      if (!retryable) throw new UnrecoverableError(message)
      throw error
    })

  if (!result.answer.trim()) throw new Error("Platform returned an empty answer.")

  const profile = task.audit.entityProfileVersion
  const analysis = profile ? analyzeManualAnswer(result.answer, profile, result.citations) : null
  const analysisRecord = analysis
    ? {
        version: 1,
        targetMentioned: analysis.targetMentioned,
        targetRecommended: analysis.targetRecommended,
        targetPosition: null,
        sentiment: analysis.sentiment,
        factRisk: analysis.factRisk,
        evidenceQuotes: analysis.evidenceQuotes as Prisma.InputJsonValue,
        confidence: analysis.confidence,
        ruleVersion: "api-rules-v2",
        modelVersion: result.productOrModel,
        visibilityScore: analysis.visibilityScore,
        visibilityLevel: analysis.visibilityLevel,
        scoreBreakdown:
          analysis.scoreBreakdown as Prisma.InputJsonValue,
        scoreVersion: analysis.scoreVersion,
      }
    : null
  const citationRecords = result.citations.map((citation, index) => {
    const url = new URL(citation.url)
    return {
      originalUrl: citation.url,
      normalizedUrl: url.toString(),
      domain: url.hostname.toLowerCase(),
      title: citation.title,
      position: index + 1,
      official: true,
    }
  })

  await prisma.$transaction(async (transaction) => {
    const existing = await transaction.answer.findFirst({
      where: { detectionTaskId: task.id },
      orderBy: { executedAt: "desc" },
      select: { id: true },
    })

    if (existing) {
      await transaction.responseAnalysisVersion.deleteMany({
        where: { answerId: existing.id },
      })
      await transaction.citation.deleteMany({
        where: { answerId: existing.id },
      })
      await transaction.answer.update({
        where: { id: existing.id },
        data: {
          model: result.productOrModel,
          content: result.answer,
          collectionMethod: CollectionMethod.API,
          searchEnabled,
          country: task.country,
          language: task.language,
          sampledAt: result.sampledAt,
          executedAt: result.sampledAt,
          rawResponse: result.raw as object | undefined,
          citations: result.citations,
          analysisVersions: analysisRecord
            ? { create: analysisRecord }
            : undefined,
          citationRecords: {
            create: citationRecords,
          },
        },
      })
    } else {
      await transaction.answer.create({
        data: {
          auditId: task.auditId,
          promptId: task.promptId,
          detectionTaskId: task.id,
          engine: task.engine,
          model: result.productOrModel,
          content: result.answer,
          collectionMethod: CollectionMethod.API,
          searchEnabled,
          country: task.country,
          language: task.language,
          sampledAt: result.sampledAt,
          executedAt: result.sampledAt,
          rawResponse: result.raw as object | undefined,
          citations: result.citations,
          analysisVersions: analysisRecord
            ? { create: analysisRecord }
            : undefined,
          citationRecords: {
            create: citationRecords,
          },
        },
      })
    }
    await transaction.detectionTask.update({
      where: { id: task.id },
      data: {
        status: analysis
          ? DetectionTaskStatus.ANALYZED
          : DetectionTaskStatus.COLLECTED,
        completedAt: new Date(),
      },
    })
    const progress = await transaction.audit.update({
      where: { id: task.auditId },
      data: { completedTasks: { increment: 1 } },
      select: {
        completedTasks: true,
        failedTasks: true,
        totalTasks: true,
      },
    })
    const waitingManualTasks = await transaction.detectionTask.count({
      where: {
        auditId: task.auditId,
        collectionMethod: CollectionMethod.MANUAL,
        status: DetectionTaskStatus.WAITING_MANUAL,
      },
    })
    const finished =
      progress.completedTasks + progress.failedTasks >= progress.totalTasks
    await transaction.audit.update({
      where: { id: task.auditId },
      data: {
        status: finished
          ? progress.failedTasks > 0
            ? AuditStatus.PARTIAL
            : AuditStatus.COMPLETED
          : waitingManualTasks > 0
            ? AuditStatus.WAITING_MANUAL
            : AuditStatus.RUNNING,
        completedAt: finished ? new Date() : null,
      },
    })
  })

  return { detectionTaskId, collected: true }
}
