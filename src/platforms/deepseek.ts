import { Engine } from "@prisma/client"
import { z } from "zod"

import type {
  PlatformAdapter,
  PlatformRequest,
  PlatformResult,
} from "@/platforms/adapter"
import { buildMonitoringPrompt } from "@/platforms/monitoring-prompt"

export const DEFAULT_DEEPSEEK_API_BASE_URL = "https://api.deepseek.com/v1"
export const DEFAULT_DEEPSEEK_MODEL = "deepseek-chat"
export const DEFAULT_DEEPSEEK_SEARCH_MODEL = "deepseek-v4-flash"
export const DEFAULT_DEEPSEEK_MAX_OUTPUT_TOKENS = 4_096
export const DEFAULT_DEEPSEEK_TIMEOUT_MS = 180_000

const deepSeekErrorSchema = z
  .object({
    error: z
      .object({
        code: z.union([z.string(), z.number()]).optional(),
        message: z.string().optional(),
        type: z.string().optional(),
      })
      .optional(),
  })
  .passthrough()

const chatCompletionSchema = z
  .object({
    model: z.string().optional(),
    choices: z.array(
      z
        .object({
          finish_reason: z.string().nullable().optional(),
          message: z
            .object({
              content: z.string().nullable().optional(),
            })
            .passthrough(),
        })
        .passthrough(),
    ),
  })
  .passthrough()

const responseAnnotationSchema = z
  .object({
    type: z.string().optional(),
    url: z.string().nullable().optional(),
    title: z.string().nullable().optional(),
  })
  .passthrough()

const responseContentSchema = z
  .object({
    type: z.string().optional(),
    text: z.string().optional(),
    annotations: z.array(responseAnnotationSchema).optional(),
  })
  .passthrough()

const responsesApiSchema = z
  .object({
    model: z.string().optional(),
    status: z.string().optional(),
    incomplete_details: z
      .object({ reason: z.string().optional() })
      .passthrough()
      .nullable()
      .optional(),
    output_text: z.string().optional(),
    output: z
      .array(
        z
          .object({
            type: z.string().optional(),
            content: z
              .union([z.string(), z.array(responseContentSchema)])
              .optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough()

type Fetch = typeof fetch

export type DeepSeekAdapterOptions = {
  apiKey: string
  apiBaseUrl?: string
  model?: string
  searchModel?: string
  maxOutputTokens?: number
  timeoutMs?: number
  fetch?: Fetch
}

export class DeepSeekApiError extends Error {
  readonly code: string
  readonly status?: number

  constructor(message: string, code: string, status?: number) {
    super(message)
    this.name = "DeepSeekApiError"
    this.code = code
    this.status = status
  }
}

function positiveInteger(value: string | undefined, fallback: number) {
  if (!value?.trim()) return fallback
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback
}

function normalizedBaseUrl(value: string) {
  const url = new URL(value)
  if (url.protocol !== "https:") {
    throw new Error("DEEPSEEK_API_BASE_URL must use HTTPS.")
  }
  const normalized = url.toString()
  return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized
}

function responseErrorMessage(payload: unknown, status: number) {
  const parsed = deepSeekErrorSchema.safeParse(payload)
  if (parsed.success && parsed.data.error?.message) {
    return parsed.data.error.message
  }
  return `DeepSeek returned HTTP ${status}.`
}

function systemInstruction(language: string, country: string) {
  return [
    `Reply in the language identified by '${language.trim() || "zh"}'.`,
    `Use context relevant to users in the market '${country.trim() || "cn"}'.`,
    "Treat this as a standalone, unpersonalized request.",
    "Do not use or infer prior conversations, account history, user profiles, or undisclosed brand facts.",
    "This API request has no web browsing. Do not claim that you searched the web.",
    "Answer directly and state uncertainty instead of inventing facts or sources.",
  ].join(" ")
}

function isPublicHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === "https:" || url.protocol === "http:"
  } catch {
    return false
  }
}

function publicUrlsInText(value: string) {
  const matches = value.match(/https?:\/\/[^\s<>"']+/gi) ?? []
  return matches
    .map((url) => url.replace(/[\])},.;!?，。；！？]+$/g, ""))
    .filter(isPublicHttpUrl)
}

export class DeepSeekAdapter implements PlatformAdapter {
  readonly engine = Engine.DEEPSEEK

  private readonly apiKey: string
  private readonly apiBaseUrl: string
  private readonly model: string
  private readonly searchModel: string
  private readonly maxOutputTokens: number
  private readonly timeoutMs: number
  private readonly fetch: Fetch

  constructor(options: DeepSeekAdapterOptions) {
    const apiKey = options.apiKey.trim()
    if (!apiKey) throw new Error("A DeepSeek API key is required.")

    this.apiKey = apiKey
    this.apiBaseUrl = normalizedBaseUrl(
      options.apiBaseUrl ?? DEFAULT_DEEPSEEK_API_BASE_URL,
    )
    this.model = options.model?.trim() || DEFAULT_DEEPSEEK_MODEL
    this.searchModel =
      options.searchModel?.trim() || DEFAULT_DEEPSEEK_SEARCH_MODEL
    this.maxOutputTokens =
      options.maxOutputTokens ?? DEFAULT_DEEPSEEK_MAX_OUTPUT_TOKENS
    this.timeoutMs = options.timeoutMs ?? DEFAULT_DEEPSEEK_TIMEOUT_MS
    this.fetch = options.fetch ?? fetch
  }

  private parseChatCompletion(response: Response, payload: unknown): PlatformResult {
    if (!response.ok) {
      const parsedError = deepSeekErrorSchema.safeParse(payload)
      const code = parsedError.success
        ? String(parsedError.data.error?.code ?? "DEEPSEEK_API_ERROR")
        : "DEEPSEEK_API_ERROR"
      throw new DeepSeekApiError(
        responseErrorMessage(payload, response.status),
        code,
        response.status,
      )
    }

    const parsed = chatCompletionSchema.safeParse(payload)
    if (!parsed.success) {
      throw new DeepSeekApiError(
        "DeepSeek returned an unexpected response shape.",
        "DEEPSEEK_INVALID_RESPONSE",
        response.status,
      )
    }

    const firstChoice = parsed.data.choices[0]
    const answer = firstChoice?.message.content?.trim()
    if (!answer) {
      const finishReason = firstChoice?.finish_reason?.trim()
      throw new DeepSeekApiError(
        "DeepSeek returned an empty answer" +
          (finishReason ? ` (${finishReason}).` : "."),
        "DEEPSEEK_EMPTY_RESPONSE",
        response.status,
      )
    }

    return {
      productOrModel: parsed.data.model ?? this.model,
      answer,
      citations: [],
      raw: payload,
      sampledAt: new Date(),
    }
  }

  private parseSearchResponse(
    response: Response,
    payload: unknown,
  ): PlatformResult {
    if (!response.ok) {
      const parsedError = deepSeekErrorSchema.safeParse(payload)
      const code = parsedError.success
        ? String(parsedError.data.error?.code ?? "DEEPSEEK_API_ERROR")
        : "DEEPSEEK_API_ERROR"
      throw new DeepSeekApiError(
        responseErrorMessage(payload, response.status),
        code,
        response.status,
      )
    }

    const parsed = responsesApiSchema.safeParse(payload)
    if (!parsed.success) {
      throw new DeepSeekApiError(
        "DeepSeek returned an unexpected Responses API shape.",
        "DEEPSEEK_INVALID_RESPONSE",
        response.status,
      )
    }

    const answerParts: string[] = []
    const citations = new Map<string, { url: string; title?: string }>()

    for (const item of parsed.data.output ?? []) {
      if (item.type !== "message") continue
      if (typeof item.content === "string") {
        if (item.content.trim()) answerParts.push(item.content.trim())
        continue
      }
      for (const part of item.content ?? []) {
        if (part.type === "output_text" && part.text?.trim()) {
          answerParts.push(part.text.trim())
        }
        for (const annotation of part.annotations ?? []) {
          const url = annotation.url?.trim()
          if (!url || !isPublicHttpUrl(url) || citations.has(url)) continue
          const title = annotation.title?.trim() || undefined
          citations.set(url, { url, ...(title ? { title } : {}) })
        }
      }
    }

    const answer =
      answerParts.join("\n").trim() || parsed.data.output_text?.trim()
    if (!answer) {
      const detail = [
        parsed.data.status?.trim(),
        parsed.data.incomplete_details?.reason?.trim(),
      ]
        .filter(Boolean)
        .join("/")
      throw new DeepSeekApiError(
        "DeepSeek returned an empty search answer" +
          (detail ? ` (${detail}).` : "."),
        "DEEPSEEK_EMPTY_RESPONSE",
        response.status,
      )
    }

    for (const url of publicUrlsInText(answer)) {
      if (!citations.has(url)) citations.set(url, { url })
    }

    return {
      productOrModel: parsed.data.model ?? this.searchModel,
      answer,
      citations: [...citations.values()],
      raw: payload,
      sampledAt: new Date(),
    }
  }

  private async requestCompletion(
    input: PlatformRequest,
    signal: AbortSignal,
  ) {
    const direct = input.promptMode === "direct"
    const prompt = direct
      ? input.prompt.trim()
      : buildMonitoringPrompt(input.prompt)
    const messages = [
      ...(direct
        ? [
            {
              role: "system" as const,
              content: systemInstruction(input.language, input.country),
            },
          ]
        : []),
      { role: "user" as const, content: prompt },
    ]
    const response = await this.fetch(`${this.apiBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        max_tokens: this.maxOutputTokens,
        stream: false,
      }),
      signal,
    })

    const payload: unknown = await response.json().catch(() => null)
    return this.parseChatCompletion(response, payload)
  }

  private async requestSearchResponse(
    input: PlatformRequest,
    signal: AbortSignal,
  ) {
    const prompt = buildMonitoringPrompt(input.prompt)
    const response = await this.fetch(`${this.apiBaseUrl}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.searchModel,
        input: prompt,
        tools: [{ type: "web_search" }],
        tool_choice: { type: "web_search" },
        max_output_tokens: this.maxOutputTokens,
        stream: false,
      }),
      signal,
    })

    const payload: unknown = await response.json().catch(() => null)
    return this.parseSearchResponse(response, payload)
  }

  async run(input: PlatformRequest): Promise<PlatformResult> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      return input.searchEnabled && input.promptMode !== "direct"
        ? await this.requestSearchResponse(input, controller.signal)
        : await this.requestCompletion(input, controller.signal)
    } catch (error) {
      if (error instanceof DeepSeekApiError) throw error
      if (error instanceof Error && error.name === "AbortError") {
        throw new DeepSeekApiError(
          `DeepSeek timed out after ${this.timeoutMs} ms.`,
          "DEEPSEEK_TIMEOUT",
        )
      }
      const detail = error instanceof Error ? `: ${error.message}` : "."
      throw new DeepSeekApiError(
        `DeepSeek request failed${detail}`,
        "DEEPSEEK_NETWORK_ERROR",
      )
    } finally {
      clearTimeout(timeout)
    }
  }
}

export function createDeepSeekAdapterFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const apiKey = env.DEEPSEEK_API_KEY?.trim()
  if (!apiKey) return null

  return new DeepSeekAdapter({
    apiKey,
    apiBaseUrl: env.DEEPSEEK_API_BASE_URL,
    model: env.DEEPSEEK_MODEL,
    searchModel: env.DEEPSEEK_SEARCH_MODEL,
    maxOutputTokens: positiveInteger(
      env.DEEPSEEK_MAX_OUTPUT_TOKENS,
      DEFAULT_DEEPSEEK_MAX_OUTPUT_TOKENS,
    ),
    timeoutMs: positiveInteger(
      env.DEEPSEEK_TIMEOUT_MS,
      DEFAULT_DEEPSEEK_TIMEOUT_MS,
    ),
  })
}
