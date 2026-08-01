import { createHash } from "node:crypto"

import { CrawlStatus, Prisma } from "@prisma/client"

import { fetchPage } from "@/crawler/fetch-page"
import {
  discoverRobotsSitemaps,
  discoverSitemapEntries,
  inferPageType,
  parseHtmlPage,
} from "@/crawler/parse-page"
import { isSameSite, normalizeHttpUrl, UnsafeUrlError } from "@/crawler/url-safety"
import { ApiError } from "@/lib/api-error"
import type { createCrawlSchema, createManualPageSchema } from "@/lib/project-input"
import { prisma } from "@/lib/prisma"
import { getOwnedProject } from "@/services/projects"
import type { z } from "zod"

type CreateCrawlInput = z.infer<typeof createCrawlSchema>
type CreateManualPageInput = z.infer<typeof createManualPageSchema>

function canonicalHash(url: string) {
  return createHash("sha256").update(url).digest("hex")
}

function normalizeProjectPageUrl(value: string, projectOrigin: string) {
  const url = normalizeHttpUrl(value)
  if (!isSameSite(url, projectOrigin)) {
    throw new ApiError(
      400,
      "PROJECT_ORIGIN_MISMATCH",
      "页面地址必须属于当前项目官网。",
    )
  }
  return url.toString()
}

function crawlUrlKey(value: string) {
  const url = normalizeHttpUrl(value)
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "")
  if (url.pathname.length > 1) {
    url.pathname = url.pathname.replace(/\/+$/, "")
  }
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key) || /^(fbclid|gclid)$/i.test(key)) {
      url.searchParams.delete(key)
    }
  }
  url.searchParams.sort()
  return `${url.hostname}:${url.port}${url.pathname}${url.search}`
}

function pagePriority(value: string) {
  const path = new URL(value).pathname.toLowerCase()
  if (path === "/" || path === "") return 0
  if (/pricing|plans|product|feature|solution|use-case|industry/.test(path)) return 1
  if (/about|company|customer|case-stud|security|trust/.test(path)) return 2
  if (/contact|demo|trial/.test(path)) return 3
  if (/blog|article|resource|guide/.test(path)) return 5
  return 4
}

function publicCrawlError(error: unknown) {
  if (error instanceof UnsafeUrlError) {
    return { code: error.code, message: error.message }
  }
  if (error instanceof Error) {
    if (/timeout|超时/i.test(error.message)) {
      return { code: "FETCH_TIMEOUT", message: "抓取请求超时。" }
    }
    return { code: "FETCH_FAILED", message: error.message.slice(0, 1000) }
  }
  return { code: "FETCH_FAILED", message: "页面抓取失败。" }
}

async function upsertSourcePage(
  brandId: string,
  canonicalUrl: string,
  originalUrl: string,
  pageType: string,
) {
  const hash = canonicalHash(canonicalUrl)
  return prisma.sourcePage.upsert({
    where: { brandId_canonicalHash: { brandId, canonicalHash: hash } },
    update: { canonicalUrl, originalUrl, pageType },
    create: {
      brandId,
      canonicalUrl,
      canonicalHash: hash,
      originalUrl,
      pageType,
    },
  })
}

async function saveCrawlFailure(
  brandId: string,
  crawlRunId: string,
  url: string,
  error: unknown,
) {
  const normalized = normalizeHttpUrl(url).toString()
  const sourcePage = await upsertSourcePage(
    brandId,
    normalized,
    normalized,
    inferPageType(normalized),
  )
  const failure = publicCrawlError(error)
  await prisma.pageSnapshot.create({
    data: {
      sourcePageId: sourcePage.id,
      crawlRunId,
      finalUrl: normalized,
      errorCode: failure.code,
      errorMessage: failure.message,
    },
  })
}

async function crawlAndSavePage(
  brandId: string,
  crawlRunId: string,
  url: string,
  projectOrigin: string,
) {
  const fetched = await fetchPage(url)
  if (!isSameSite(fetched.finalUrl, projectOrigin)) {
    throw new UnsafeUrlError(
      "REDIRECT_SITE_MISMATCH",
      "抓取重定向离开了当前项目官网。",
    )
  }
  const contentType = String(fetched.headers["content-type"] ?? "").slice(0, 191)
  const isHtml = /text\/html|application\/xhtml\+xml/i.test(contentType)
  const parsed = isHtml ? parseHtmlPage(fetched.body, fetched.finalUrl) : null
  const preferredCanonical =
    parsed?.canonical && isSameSite(parsed.canonical, projectOrigin)
      ? parsed.canonical
      : normalizeHttpUrl(fetched.finalUrl).toString()
  const sourcePage = await upsertSourcePage(
    brandId,
    preferredCanonical,
    normalizeHttpUrl(url).toString(),
    inferPageType(preferredCanonical),
  )
  const statusFailure = fetched.statusCode < 200 || fetched.statusCode >= 400
  const shellFailure = Boolean(parsed && parsed.body.length < 120)

  await prisma.pageSnapshot.create({
    data: {
      sourcePageId: sourcePage.id,
      crawlRunId,
      statusCode: fetched.statusCode,
      finalUrl: fetched.finalUrl,
      responseTimeMs: fetched.responseTimeMs,
      contentType: contentType || null,
      title: parsed?.title,
      description: parsed?.description,
      h1: parsed?.h1,
      body: parsed?.body,
      structuredData: parsed?.structuredData as Prisma.InputJsonValue | undefined,
      canonical: parsed?.canonical,
      robots: parsed?.robots as Prisma.InputJsonValue | undefined,
      language: parsed?.language,
      internalLinks: parsed?.internalLinks as Prisma.InputJsonValue | undefined,
      contentFingerprint: parsed?.contentFingerprint,
      truncated: fetched.truncated || Boolean(parsed?.truncated),
      errorCode: statusFailure
        ? `HTTP_${fetched.statusCode}`
        : !isHtml
          ? "UNSUPPORTED_CONTENT_TYPE"
          : shellFailure
            ? "CLIENT_RENDERED_SHELL"
            : null,
      errorMessage: statusFailure
        ? `官网返回 HTTP ${fetched.statusCode}。`
        : !isHtml
          ? "响应不是可解析的 HTML 页面。"
          : shellFailure
            ? "初始 HTML 正文过少，页面可能依赖客户端 JavaScript 渲染。"
            : null,
    },
  })

  return {
    sourcePageId: sourcePage.id,
    success: !statusFailure && isHtml,
    links: parsed?.internalLinks ?? [],
  }
}

async function discoverSiteMapCandidates(projectOrigin: string) {
  const sitemapQueue = [new URL("/sitemap.xml", projectOrigin).toString()]
  const queuedSitemaps = new Set(sitemapQueue)
  try {
    const robots = await fetchPage(new URL("/robots.txt", projectOrigin).toString())
    if (robots.statusCode >= 200 && robots.statusCode < 400) {
      for (const location of discoverRobotsSitemaps(robots.body, projectOrigin)) {
        if (!queuedSitemaps.has(location)) {
          queuedSitemaps.add(location)
          sitemapQueue.push(location)
        }
      }
    }
  } catch {
    // robots.txt is optional and must not block the main crawl.
  }

  const candidates = new Set<string>()
  const visitedSitemaps = new Set<string>()
  while (
    sitemapQueue.length > 0 &&
    visitedSitemaps.size < 25 &&
    candidates.size < 200
  ) {
    const location = sitemapQueue.shift()
    if (!location || visitedSitemaps.has(location)) continue
    visitedSitemaps.add(location)

    try {
      const sitemap = await fetchPage(location)
      if (sitemap.statusCode >= 200 && sitemap.statusCode < 400) {
        const entries = discoverSitemapEntries(sitemap.body, projectOrigin)
        for (const pageUrl of entries.pageUrls) {
          if (candidates.size >= 200) break
          candidates.add(pageUrl)
        }
        for (const childSitemap of entries.sitemapUrls) {
          if (!queuedSitemaps.has(childSitemap)) {
            queuedSitemaps.add(childSitemap)
            sitemapQueue.push(childSitemap)
          }
        }
      }
    } catch {
      // A missing or malformed sitemap is not a crawl failure.
    }
  }
  return [...candidates]
}

export async function createCrawlRun(
  brandId: string,
  userId: string,
  input: CreateCrawlInput,
) {
  const project = await getOwnedProject(brandId, userId)
  if (project.archivedAt) {
    throw new ApiError(409, "PROJECT_ARCHIVED", "归档项目不能启动抓取。")
  }
  const requestedUrl = normalizeProjectPageUrl(input.url ?? project.domain, project.domain)
  return prisma.crawlRun.create({
    data: {
      brandId,
      requestedUrl,
      maxPages: input.maxPages,
    },
  })
}

export async function markCrawlQueueFailed(crawlId: string, message: string) {
  return prisma.crawlRun.update({
    where: { id: crawlId },
    data: { status: CrawlStatus.FAILED, errorMessage: message, completedAt: new Date() },
  })
}

export async function processCrawlRun(crawlId: string) {
  const crawl = await prisma.crawlRun.findUnique({
    where: { id: crawlId },
    include: { brand: true },
  })
  if (!crawl) throw new Error(`Crawl run ${crawlId} does not exist.`)
  if (
    crawl.status === CrawlStatus.COMPLETED ||
    crawl.status === CrawlStatus.PARTIAL ||
    crawl.status === CrawlStatus.CANCELLED
  ) {
    return { crawlId, skipped: true }
  }

  const claimed = await prisma.crawlRun.updateMany({
    where: { id: crawlId, status: { in: [CrawlStatus.QUEUED, CrawlStatus.FAILED] } },
    data: {
      status: CrawlStatus.RUNNING,
      startedAt: crawl.startedAt ?? new Date(),
      completedAt: null,
      errorMessage: null,
    },
  })
  if (claimed.count === 0) return { crawlId, skipped: true }

  const projectOrigin = normalizeHttpUrl(crawl.brand.domain).origin
  const queued = [normalizeProjectPageUrl(crawl.requestedUrl, projectOrigin)]
  const queuedKeys = new Set(queued.map(crawlUrlKey))
  const visited = new Set<string>()
  const completedSourcePageIds = new Set<string>()
  let completedPages = 0
  let failedPages = 0

  try {
    const sitemapCandidates = await discoverSiteMapCandidates(projectOrigin)
    for (const candidate of sitemapCandidates) {
      const candidateKey = crawlUrlKey(candidate)
      if (!queuedKeys.has(candidateKey)) {
        queuedKeys.add(candidateKey)
        queued.push(candidate)
      }
    }

    await prisma.crawlRun.update({
      where: { id: crawlId },
      data: { discoveredPages: queuedKeys.size },
    })
    while (
      queued.length &&
      completedPages + failedPages < crawl.maxPages &&
      visited.size < crawl.maxPages * 4
    ) {
      queued.sort((left, right) => pagePriority(left) - pagePriority(right))
      const current = queued.shift()
      if (!current) continue
      const currentKey = crawlUrlKey(current)
      if (visited.has(currentKey)) continue
      visited.add(currentKey)

      try {
        const result = await crawlAndSavePage(
          crawl.brandId,
          crawlId,
          current,
          projectOrigin,
        )
        if (result.success && !completedSourcePageIds.has(result.sourcePageId)) {
          completedSourcePageIds.add(result.sourcePageId)
          completedPages += 1
        } else if (!result.success) {
          failedPages += 1
        }
        for (const link of result.links) {
          const linkKey = crawlUrlKey(link)
          if (isSameSite(link, projectOrigin) && !queuedKeys.has(linkKey)) {
            queuedKeys.add(linkKey)
            queued.push(link)
          }
        }
      } catch (error) {
        failedPages += 1
        await saveCrawlFailure(crawl.brandId, crawlId, current, error)
      }

      await prisma.crawlRun.update({
        where: { id: crawlId },
        data: {
          discoveredPages: queuedKeys.size,
          completedPages,
          failedPages,
        },
      })
    }

    const status =
      completedPages === 0
        ? CrawlStatus.FAILED
        : failedPages > 0
          ? CrawlStatus.PARTIAL
          : CrawlStatus.COMPLETED
    return prisma.crawlRun.update({
      where: { id: crawlId },
      data: {
        status,
        discoveredPages: queuedKeys.size,
        completedPages,
        failedPages,
        completedAt: new Date(),
        errorMessage: completedPages === 0 ? "没有抓取到可用的 HTML 页面。" : null,
      },
    })
  } catch (error) {
    const failure = publicCrawlError(error)
    await prisma.crawlRun.update({
      where: { id: crawlId },
      data: {
        status: CrawlStatus.FAILED,
        completedPages,
        failedPages,
        errorMessage: failure.message,
        completedAt: new Date(),
      },
    })
    throw error
  }
}

export async function listCrawlRuns(brandId: string, userId: string) {
  await getOwnedProject(brandId, userId)
  const runs = await prisma.crawlRun.findMany({
    where: { brandId },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      snapshots: {
        orderBy: { crawledAt: "asc" },
        select: {
          statusCode: true,
          finalUrl: true,
          errorCode: true,
          sourcePage: { select: { canonicalUrl: true } },
        },
      },
    },
  })

  return runs.map(({ snapshots, ...run }) => ({
    ...run,
    pages: snapshots.map((snapshot) => {
      const url = snapshot.finalUrl ?? snapshot.sourcePage.canonicalUrl
      const successfulStatus =
        snapshot.statusCode !== null &&
        snapshot.statusCode >= 200 &&
        snapshot.statusCode < 400
      return {
        url,
        statusCode: snapshot.statusCode,
        errorCode: snapshot.errorCode,
        success:
          successfulStatus &&
          snapshot.errorCode !== "UNSUPPORTED_CONTENT_TYPE",
      }
    }),
  }))
}

export async function listProjectPages(brandId: string, userId: string) {
  await getOwnedProject(brandId, userId)
  return prisma.sourcePage.findMany({
    where: { brandId },
    orderBy: [{ pageType: "asc" }, { updatedAt: "desc" }],
    include: {
      snapshots: { orderBy: { crawledAt: "desc" }, take: 5 },
      _count: { select: { snapshots: true } },
    },
    take: 100,
  })
}

export async function createManualPage(
  brandId: string,
  userId: string,
  input: CreateManualPageInput,
) {
  const project = await getOwnedProject(brandId, userId)
  const url = normalizeProjectPageUrl(input.url, project.domain)
  const sourcePage = await upsertSourcePage(
    brandId,
    url,
    url,
    inferPageType(url),
  )
  const body = input.body.replace(/\s+/g, " ").trim()
  return prisma.pageSnapshot.create({
    data: {
      sourcePageId: sourcePage.id,
      finalUrl: url,
      title: input.title,
      description: input.description,
      h1: input.h1,
      body,
      language: input.language,
      contentType: "text/plain; source=manual",
      contentFingerprint: createHash("sha256").update(body).digest("hex"),
      errorCode: "MANUAL_ENTRY",
      errorMessage: "该快照由用户手工录入，未经过自动抓取。",
    },
    include: { sourcePage: true },
  })
}
