import { Worker } from "bullmq"
import { CollectionMethod, DetectionTaskStatus } from "@prisma/client"

import { enqueueCollection, getRedisConnection } from "@/jobs/queue"
import { queueNames } from "@/jobs/schemas"
import { prisma } from "@/lib/prisma"
import { processCollectionJob } from "@/worker/processors/collect"
import { processCrawlJob } from "@/worker/processors/crawl"

import { registerConfiguredPlatformAdapters } from '@/platforms/register'

const configuredPlatforms = registerConfiguredPlatformAdapters()

const collectionWorker = new Worker(queueNames.collect, processCollectionJob, {
  connection: getRedisConnection(),
  concurrency: Number(process.env.COLLECTION_WORKER_CONCURRENCY ?? 3),
})

const crawlWorker = new Worker(queueNames.crawl, processCrawlJob, {
  connection: getRedisConnection(),
  concurrency: Number(process.env.CRAWL_WORKER_CONCURRENCY ?? 2),
})

async function recoverCollectionJobs() {
  const staleBefore = new Date(Date.now() - 10 * 60 * 1_000)

  // A worker crash can leave a task marked RUNNING while its BullMQ job is gone.
  // Return only old API tasks to the queue; active requests remain untouched.
  await prisma.detectionTask.updateMany({
    where: {
      collectionMethod: CollectionMethod.API,
      status: DetectionTaskStatus.RUNNING,
      updatedAt: { lt: staleBefore },
    },
    data: {
      status: DetectionTaskStatus.QUEUED,
      startedAt: null,
      completedAt: null,
    },
  })

  const tasks = await prisma.detectionTask.findMany({
    where: {
      collectionMethod: CollectionMethod.API,
      status: DetectionTaskStatus.QUEUED,
    },
    select: { id: true, idempotencyKey: true },
  })

  let recovered = 0
  for (const task of tasks) {
    try {
      await enqueueCollection(
        { detectionTaskId: task.id },
        task.idempotencyKey,
      )
      recovered += 1
    } catch (error) {
      console.error("Failed to recover collection task", {
        taskId: task.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  console.info("Collection job recovery finished", {
    found: tasks.length,
    recovered,
  })
}
collectionWorker.on("completed", (job) => {
  console.info("Collection job completed", { jobId: job.id })
})

collectionWorker.on("failed", (job, error) => {
  console.error("Collection job failed", { jobId: job?.id, error: error.message })
})

crawlWorker.on("completed", (job) => {
  console.info("Crawl job completed", { jobId: job.id })
})

crawlWorker.on("failed", (job, error) => {
  console.error("Crawl job failed", { jobId: job?.id, error: error.message })
})

async function shutdown(signal: string) {
  console.info("Stopping worker", { signal })
  await Promise.all([collectionWorker.close(), crawlWorker.close()])
  await getRedisConnection().quit()
  process.exit(0)
}

process.on("SIGINT", () => void shutdown("SIGINT"))
process.on("SIGTERM", () => void shutdown("SIGTERM"))

void recoverCollectionJobs().catch((error) => {
  console.error("Collection job recovery failed", {
    error: error instanceof Error ? error.message : String(error),
  })
})
console.info("GEO worker started", {
  queues: [queueNames.crawl, queueNames.collect],
  platforms: configuredPlatforms,
  concurrency: {
    crawl: crawlWorker.opts.concurrency,
    collect: collectionWorker.opts.concurrency,
  },
})
