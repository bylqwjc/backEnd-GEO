import { createHash } from "node:crypto"

import { load } from "cheerio"
import { isSameSite, normalizeHttpUrl } from "@/crawler/url-safety"

const MAX_BODY_CHARACTERS = 100_000
const MAX_LINKS = 200

function compact(value: string | undefined | null) {
  return value?.replace(/\s+/g, " ").trim() || undefined
}

function resolveOptionalUrl(value: string | undefined, base: string) {
  if (!value) return undefined
  try {
    return normalizeHttpUrl(value, base).toString()
  } catch {
    return undefined
  }
}

function parseStructuredData(rawValues: Array<string | null>) {
  const values: unknown[] = []
  for (const raw of rawValues.slice(0, 50)) {
    if (!raw) continue
    try {
      values.push(JSON.parse(raw))
    } catch {
      values.push({ invalidJson: true, raw: raw.slice(0, 10_000) })
    }
  }
  return values
}

export function inferPageType(url: string) {
  const path = new URL(url).pathname.toLowerCase()
  if (path === "/" || path === "") return "HOME"
  if (/pricing|plans|price/.test(path)) return "PRICING"
  if (/product|feature|platform/.test(path)) return "PRODUCT"
  if (/solution|use-case|industry/.test(path)) return "SOLUTION"
  if (/about|company/.test(path)) return "ABOUT"
  if (/blog|article|resource|guide/.test(path)) return "CONTENT"
  if (/contact|demo|trial/.test(path)) return "CONVERSION"
  return "OTHER"
}

export function parseHtmlPage(html: string, finalUrl: string) {
  const $ = load(html)
  const structuredData = parseStructuredData(
    $('script[type="application/ld+json"]').toArray().map((element) => $(element).html()),
  )
  const canonical = resolveOptionalUrl($("link[rel='canonical']").first().attr("href"), finalUrl)
  const robotsContent = compact($("meta[name='robots']").first().attr("content"))
  const internalLinks: string[] = []
  const seen = new Set<string>()

  $("a[href]").each((_index, element) => {
    if (internalLinks.length >= MAX_LINKS) return false
    const href = $(element).attr("href")
    if (!href) return
    try {
      const target = normalizeHttpUrl(href, finalUrl)
      if (!isSameSite(target, finalUrl)) return
      target.hash = ""
      const value = target.toString()
      if (!seen.has(value)) {
        seen.add(value)
        internalLinks.push(value)
      }
    } catch {
      // Ignore non-HTTP and malformed links discovered in the page.
    }
  })

  $("script, style, noscript, template, svg").remove()
  const contentRoot = $("main").first().length > 0 ? $("main").first() : $("body")
  contentRoot.find("nav, header, footer, aside").remove()
  contentRoot.find("br").replaceWith("\n")
  contentRoot
    .find("h1, h2, h3, h4, p, li, blockquote, section, article")
    .each((_index, element) => {
      $(element).append("\n")
    })
  const unboundedBody = contentRoot
    .text()
    .replace(/ /g, " ")
    .replace(/[ 	]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  const body = unboundedBody.slice(0, MAX_BODY_CHARACTERS)

  return {
    title: compact($("title").first().text()),
    description: compact($("meta[name='description']").first().attr("content")),
    h1: compact($("h1").first().text()),
    body,
    structuredData,
    canonical,
    robots: robotsContent
      ? { raw: robotsContent, directives: robotsContent.toLowerCase().split(",").map((item) => item.trim()) }
      : undefined,
    language: compact($("html").attr("lang"))?.slice(0, 20),
    internalLinks,
    contentFingerprint: createHash("sha256").update(body).digest("hex"),
    truncated: unboundedBody.length > MAX_BODY_CHARACTERS,
  }
}

export function discoverSitemapEntries(xml: string, baseUrl: string) {
  const $ = load(xml, { xmlMode: true })

  function collect(selector: string, limit: number) {
    const urls: string[] = []
    const seen = new Set<string>()
    $(selector).each((_index, element) => {
      if (urls.length >= limit) return false
      const raw = compact($(element).text())
      if (!raw) return
      try {
        const value = normalizeHttpUrl(raw, baseUrl).toString()
        if (isSameSite(value, baseUrl) && !seen.has(value)) {
          seen.add(value)
          urls.push(value)
        }
      } catch {
        // Ignore malformed sitemap entries.
      }
    })
    return urls
  }

  return {
    pageUrls: collect("url > loc", 200),
    sitemapUrls: collect("sitemap > loc", 50),
  }
}

export function discoverSitemapUrls(xml: string, baseUrl: string) {
  return discoverSitemapEntries(xml, baseUrl).pageUrls
}

export function discoverRobotsSitemaps(robots: string, baseUrl: string) {
  const urls: string[] = []
  for (const line of robots.split(/\r?\n/)) {
    const match = /^\s*sitemap\s*:\s*(\S+)/i.exec(line)
    if (!match) continue
    try {
      const value = normalizeHttpUrl(match[1], baseUrl).toString()
      if (isSameSite(value, baseUrl)) urls.push(value)
    } catch {
      // Ignore malformed robots.txt sitemap entries.
    }
  }
  return [...new Set(urls)].slice(0, 10)
}
