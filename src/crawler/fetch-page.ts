import * as http from "node:http"
import * as https from "node:https"
import type { IncomingHttpHeaders } from "node:http"
import type { LookupFunction } from "node:net"

import { normalizeHttpUrl, resolvePublicUrl } from "@/crawler/url-safety"

const MAX_REDIRECTS = 5
const MAX_RESPONSE_BYTES = 2_000_000
const REQUEST_TIMEOUT_MS = 15_000

export type PageFetchResult = {
  requestedUrl: string
  finalUrl: string
  statusCode: number
  headers: IncomingHttpHeaders
  body: string
  responseTimeMs: number
  truncated: boolean
}

async function requestOnce(url: URL): Promise<Omit<PageFetchResult, "requestedUrl" | "finalUrl">> {
  const resolved = await resolvePublicUrl(url)
  const transport = resolved.url.protocol === "https:" ? https : http
  const startedAt = Date.now()

  return new Promise((resolve, reject) => {
    const pinnedLookup = ((
      _hostname: string,
      options: { all?: boolean } | number,
      callback: (...args: unknown[]) => void,
    ) => {
      if (typeof options === "object" && options.all) {
        callback(null, [{ address: resolved.address, family: resolved.family }])
        return
      }
      callback(null, resolved.address, resolved.family)
    }) as LookupFunction

    const request = transport.request(
      resolved.url,
      {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.5",
          "Accept-Encoding": "identity",
          "User-Agent": "GEO-Pulse-Crawler/0.1 (+website content audit)",
        },
        lookup: pinnedLookup,
      },
      (response) => {
        const chunks: Buffer[] = []
        let bytes = 0
        let truncated = false
        let settled = false

        const finish = () => {
          if (settled) return
          settled = true
          resolve({
            statusCode: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString("utf8"),
            responseTimeMs: Date.now() - startedAt,
            truncated,
          })
        }

        response.on("data", (chunk: Buffer) => {
          if (truncated) return
          const remaining = MAX_RESPONSE_BYTES - bytes
          if (chunk.length > remaining) {
            if (remaining > 0) chunks.push(chunk.subarray(0, remaining))
            bytes = MAX_RESPONSE_BYTES
            truncated = true
            response.destroy()
            finish()
            return
          }
          chunks.push(chunk)
          bytes += chunk.length
        })
        response.on("end", finish)
        response.on("error", (error) => {
          if (truncated) finish()
          else reject(error)
        })
      },
    )

    request.setTimeout(REQUEST_TIMEOUT_MS, () => {
      request.destroy(new Error("抓取请求超时。"))
    })
    request.on("error", reject)
    request.end()
  })
}

export async function fetchPage(input: string): Promise<PageFetchResult> {
  const requested = normalizeHttpUrl(input)
  let current = requested

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const result = await requestOnce(current)
    const location = result.headers.location
    const redirected =
      [301, 302, 303, 307, 308].includes(result.statusCode) && typeof location === "string"

    if (!redirected) {
      return {
        requestedUrl: requested.toString(),
        finalUrl: current.toString(),
        ...result,
      }
    }
    if (redirectCount === MAX_REDIRECTS) {
      throw new Error(`抓取重定向超过 ${MAX_REDIRECTS} 次。`)
    }

    current = normalizeHttpUrl(location, current)
  }

  throw new Error("抓取重定向处理失败。")
}
