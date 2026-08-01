import { Worker } from "bullmq"

import { getRedisConnection } from "@/jobs/queue"
import { queueNames } from "@/jobs/schemas"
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

console.info("GEO worker started", {
  queues: [queueNames.crawl, queueNames.collect],
  platforms: configuredPlatforms,
  concurrency: {
    crawl: crawlWorker.opts.concurrency,
    collect: collectionWorker.opts.concurrency,
  },
})
