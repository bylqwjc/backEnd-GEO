import type { Job } from "bullmq"

import { crawlJobSchema, type CrawlJob } from "@/jobs/schemas"
import { processCrawlRun } from "@/services/crawls"

export async function processCrawlJob(job: Job<CrawlJob>) {
  const { crawlId } = crawlJobSchema.parse(job.data)
  return processCrawlRun(crawlId)
}
