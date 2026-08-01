import type { NextRequest } from "next/server"

import { enqueueCrawl } from "@/jobs/queue"
import { ApiError, handleApiError } from "@/lib/api-error"
import { apiJson, preflightResponse } from "@/lib/cors"
import { createCrawlSchema } from "@/lib/project-input"
import { parseRequestBody, requireRequestUser } from "@/lib/route"
import {
  createCrawlRun,
  listCrawlRuns,
  markCrawlQueueFailed,
} from "@/services/crawls"

export const runtime = "nodejs"

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    return apiJson({ data: await listCrawlRuns(id, user.id) })
  } catch (error) {
    return handleApiError(error, "Failed to list crawl runs")
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const user = await requireRequestUser(request)
    const { id } = await context.params
    const input = await parseRequestBody(request, createCrawlSchema)
    const crawl = await createCrawlRun(id, user.id, input)
    try {
      await enqueueCrawl({ brandId: id, crawlId: crawl.id }, `crawl:${crawl.id}`)
    } catch (error) {
      console.error("Failed to enqueue crawl", { crawlId: crawl.id, error })
      await markCrawlQueueFailed(crawl.id, "抓取队列暂不可用，请启动 Redis 后重试或手工录入页面。")
      throw new ApiError(
        503,
        "CRAWL_QUEUE_UNAVAILABLE",
        "抓取队列暂不可用，请启动 Redis 后重试或手工录入页面。",
        { crawlId: crawl.id },
      )
    }
    return apiJson({ data: crawl }, { status: 202 })
  } catch (error) {
    return handleApiError(error, "Failed to create crawl run")
  }
}

export function OPTIONS() {
  return preflightResponse()
}
