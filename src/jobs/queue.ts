import { createHash } from "node:crypto"

import { Queue, type JobsOptions } from "bullmq"
import IORedis from "ioredis"

import {
  collectionJobSchema,
  crawlJobSchema,
  queueNames,
  type CollectionJob,
  type CrawlJob,
} from "@/jobs/schemas"

const globalForQueue = globalThis as unknown as {
  redis?: IORedis
  producerRedis?: IORedis
  collectionQueue?: Queue<CollectionJob>
  crawlQueue?: Queue<CrawlJob>
}

export function getRedisConnection() {
  const redisUrl = process.env.REDIS_URL
  if (!redisUrl) throw new Error("REDIS_URL is required to use background jobs.")

  if (!globalForQueue.redis) {
    globalForQueue.redis = new IORedis(redisUrl, {
      enableReadyCheck: false,
      maxRetriesPerRequest: null,
    })
  }
  return globalForQueue.redis
}

function getProducerRedisConnection() {
  const redisUrl = process.env.REDIS_URL
  if (!redisUrl) throw new Error("REDIS_URL is required to use background jobs.")

  if (globalForQueue.producerRedis?.status === 'end') {
    globalForQueue.producerRedis = undefined
  }
  if (!globalForQueue.producerRedis) {
    globalForQueue.producerRedis = new IORedis(redisUrl, {
      enableReadyCheck: false,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 1_500,
      retryStrategy: (attempt) => Math.min(attempt * 250, 2_000),
    })
  }
  return globalForQueue.producerRedis
}

export function getCollectionQueue() {
  if (
    globalForQueue.collectionQueue &&
    globalForQueue.producerRedis?.status === 'end'
  ) {
    void globalForQueue.collectionQueue.close().catch(() => undefined)
    globalForQueue.collectionQueue = undefined
    globalForQueue.producerRedis = undefined
  }
  if (!globalForQueue.collectionQueue) {
    globalForQueue.collectionQueue = new Queue<CollectionJob>(queueNames.collect, {
      connection: getProducerRedisConnection(),
    })
  }
  return globalForQueue.collectionQueue
}

export function getCrawlQueue() {
  if (!globalForQueue.crawlQueue) {
    globalForQueue.crawlQueue = new Queue<CrawlJob>(queueNames.crawl, {
      connection: getProducerRedisConnection(),
    })
  }
  return globalForQueue.crawlQueue
}

function defaultJobOptions(idempotencyKey: string): JobsOptions {
  return {
    // BullMQ reserves ":" in job IDs, while domain idempotency keys use it.
    jobId: createHash("sha256").update(idempotencyKey).digest("hex"),
    attempts: 3,
    backoff: { type: "exponential", delay: 2_000 },
    removeOnComplete: { count: 1_000 },
    removeOnFail: { count: 5_000 },
  }
}

export async function enqueueCollection(
  input: CollectionJob,
  idempotencyKey: string,
) {
  const payload = collectionJobSchema.parse(input)
  return getCollectionQueue().add(
    "collect-response",
    payload,
    defaultJobOptions(idempotencyKey),
  )
}

export async function enqueueCrawl(input: CrawlJob, idempotencyKey: string) {
  const payload = crawlJobSchema.parse(input)
  return getCrawlQueue().add(
    "crawl-project",
    payload,
    {
      ...defaultJobOptions(idempotencyKey),
      attempts: 2,
      backoff: { type: "exponential", delay: 5_000 },
    },
  )
}
