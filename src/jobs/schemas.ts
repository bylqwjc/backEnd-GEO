import { z } from "zod"

export const queueNames = {
  crawl: "geo-crawl",
  collect: "geo-collect",
  analyze: "geo-analyze",
  audit: "geo-audit",
  verify: "geo-verify",
  aggregate: "geo-aggregate",
} as const

export const crawlJobSchema = z.object({
  brandId: z.string().min(1),
  crawlId: z.string().min(1),
})

export const collectionJobSchema = z.object({
  detectionTaskId: z.string().min(1),
})

export const analysisJobSchema = z.object({
  answerId: z.string().min(1),
})

export const auditJobSchema = z.object({
  brandId: z.string().min(1),
  snapshotIds: z.array(z.string().min(1)).min(1),
})

export const verificationJobSchema = z.object({
  verificationId: z.string().min(1),
})

export const aggregateJobSchema = z.object({
  auditId: z.string().min(1),
})

export type CollectionJob = z.infer<typeof collectionJobSchema>
export type CrawlJob = z.infer<typeof crawlJobSchema>
