import { Engine } from "@prisma/client"
import { z } from "zod"

import type {
  PlatformAdapter,
  PlatformRequest,
  PlatformResult,
} from "@/platforms/adapter"
import { buildMonitoringPrompt } from "@/platforms/monitoring-prompt"

export const DEFAULT_KIMI_API_BASE_URL = "https://api.moonshot.cn/v1"
export const DEFAULT_KIMI_MODEL = "kimi-k3"
export const DEFAULT_KIMI_SEARCH_FORMULA = "moonshot/web-search:latest"
export const DEFAULT_KIMI_MAX_OUTPUT_TOKENS = 4_096
export const DEFAULT_KIMI_MAX_TOOL_ROUNDS = 4
export const DEFAULT_KIMI_TIMEOUT_MS = 180_000

const kimiErrorSchema = z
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

const toolCallSchema = z
  .object({
    id: z.string(),
    type: z.string().optional(),
    function: z
      .object({
        name: z.string(),
        arguments: z.string(),
      })
      .passthrough(),
  })
  .passthrough()

const chatMessageSchema = z
  .object({
    role: z.string(),
    content: z.string().nullable().optional(),
    reasoning_content: z.string().nullable().optional(),
    tool_calls: z.array(toolCallSchema).optional(),
  })
  .passthrough()

const chatCompletionSchema = z
  .object({
    model: z.string().optional(),
    choices: z.array(
      z
        .object({
          finish_reason: z.string().nullable().optional(),
          message: chatMessageSchema,
        })
        .passthrough(),
    ),
  })
  .passthrough()

const formulaToolsSchema = z
  .object({
    tools: z.array(z.object({}).passthrough()).min(1),
  })
  .passthrough()

const formulaFiberSchema = z
  .object({
    status: z.string().optional(),
    context: z
      .object({
        encrypted_output: z.string().optional(),
        output: z.unknown().optional(),
      })
      .passthrough()
      .optional(),
    output: z.unknown().optional(),
  })
  .passthrough()

type Fetch = typeof fetch

export type KimiAdapterOptions = {
  apiKey: string
  apiBaseUrl?: string
  model?: string
  searchFormula?: string
  maxOutputTokens?: number
  maxToolRounds?: number
  timeoutMs?: number
  fetch?: Fetch
}

export class KimiApiError extends Error {
  readonly code: string
  readonly status?: number

  constructor(message: string, code: string, status?: number) {
    super(message)
    this.name = "KimiApiError"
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
    throw new Error("KIMI_API_BASE_URL must use HTTPS.")
  }
  const normalized = url.toString()
  return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized
}

function normalizedFormula(value: string) {
  const normalized = value.trim()
  if (!/^[a-z0-9._-]+\/[a-z0-9._-]+:[a-z0-9._-]+$/i.test(normalized)) {
    throw new Error("KIMI_SEARCH_FORMULA must be a valid Formula URI.")
  }
  return normalized
}

function responseErrorMessage(payload: unknown, status: number) {
  const parsed = kimiErrorSchema.safeParse(payload)
  if (parsed.success && parsed.data.error?.message) {
    return parsed.data.error.message
  }
  return `Kimi returned HTTP ${status}.`
}

function isPublicHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === "https:" || url.protocol === "http:"
  } catch {
    return false
  }
}

function cleanedUrl(value: string) {
  return value.replace(/[\])},.;!?]+$/g, "")
}

function collectCitations(
  value: unknown,
  citations: Map<string, { url: string; title?: string }>,
) {
  if (typeof value === "string") {
    const markdownLinks = value.matchAll(/\[([^\]]+)]\((https?:\/\/[^\s)]+)\)/gi)
    for (const match of markdownLinks) {
      const url = cleanedUrl(match[2])
      if (!isPublicHttpUrl(url) || citations.has(url)) continue
      citations.set(url, { url, title: match[1].trim() || undefined })
    }
    for (const match of value.match(/https?:\/\/[^\s<>"']+/gi) ?? []) {
      const url = cleanedUrl(match)
      if (isPublicHttpUrl(url) && !citations.has(url)) citations.set(url, { url })
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectCitations(item, citations)
    return
  }
  if (!value || typeof value !== "object") return

  const record = value as Record<string, unknown>
  if (typeof record.url === "string") {
    const url = cleanedUrl(record.url)
    if (isPublicHttpUrl(url) && !citations.has(url)) {
      const title =
        typeof record.title === "string" && record.title.trim()
          ? record.title.trim()
          : undefined
      citations.set(url, { url, ...(title ? { title } : {}) })
    }
  }
  for (const item of Object.values(record)) collectCitations(item, citations)
}

function formulaOutput(payload: unknown, status: number) {
  const parsed = formulaFiberSchema.safeParse(payload)
  if (!parsed.success) {
    throw new KimiApiError(
      "Kimi returned an unexpected Formula response shape.",
      "KIMI_INVALID_RESPONSE",
      status,
    )
  }
  if (parsed.data.status && parsed.data.status !== "succeeded") {
    throw new KimiApiError(
      `Kimi web search failed with status '${parsed.data.status}'.`,
      "KIMI_SEARCH_ERROR",
      status,
    )
  }
  const output =
    parsed.data.context?.encrypted_output ??
    parsed.data.context?.output ??
    parsed.data.output
  if (output === undefined || output === null) {
    throw new KimiApiError(
      "Kimi web search returned no tool output.",
      "KIMI_EMPTY_SEARCH_RESPONSE",
      status,
    )
  }
  return typeof output === "string" ? output : JSON.stringify(output)
}

export class KimiAdapter implements PlatformAdapter {
  readonly engine = Engine.KIMI

  private readonly apiKey: string
  private readonly apiBaseUrl: string
  private readonly model: string
  private readonly searchFormula: string
  private readonly maxOutputTokens: number
  private readonly maxToolRounds: number
  private readonly timeoutMs: number
  private readonly fetch: Fetch

  constructor(options: KimiAdapterOptions) {
    const apiKey = options.apiKey.trim()
    if (!apiKey) throw new Error("A Kimi API key is required.")

    this.apiKey = apiKey
    this.apiBaseUrl = normalizedBaseUrl(
      options.apiBaseUrl ?? DEFAULT_KIMI_API_BASE_URL,
    )
    this.model = options.model?.trim() || DEFAULT_KIMI_MODEL
    this.searchFormula = normalizedFormula(
      options.searchFormula ?? DEFAULT_KIMI_SEARCH_FORMULA,
    )
    this.maxOutputTokens =
      options.maxOutputTokens ?? DEFAULT_KIMI_MAX_OUTPUT_TOKENS
    this.maxToolRounds = options.maxToolRounds ?? DEFAULT_KIMI_MAX_TOOL_ROUNDS
    this.timeoutMs = options.timeoutMs ?? DEFAULT_KIMI_TIMEOUT_MS
    this.fetch = options.fetch ?? fetch
  }

  private async requestJson(
    path: string,
    init: RequestInit,
    signal: AbortSignal,
  ) {
    const response = await this.fetch(`${this.apiBaseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      signal,
    })
    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const parsedError = kimiErrorSchema.safeParse(payload)
      const code = parsedError.success
        ? String(parsedError.data.error?.code ?? "KIMI_API_ERROR")
        : "KIMI_API_ERROR"
      throw new KimiApiError(
        responseErrorMessage(payload, response.status),
        code,
        response.status,
      )
    }
    return { payload, status: response.status }
  }

  private async requestCompletion(
    messages: unknown[],
    signal: AbortSignal,
    tools?: Array<Record<string, unknown>>,
    toolChoice?: "required" | "auto",
  ) {
    const { payload, status } = await this.requestJson(
      "/chat/completions",
      {
        method: "POST",
        body: JSON.stringify({
          model: this.model,
          messages,
          max_tokens: this.maxOutputTokens,
          stream: false,
          ...(tools ? { tools } : {}),
          ...(toolChoice ? { tool_choice: toolChoice } : {}),
        }),
      },
      signal,
    )
    const parsed = chatCompletionSchema.safeParse(payload)
    if (!parsed.success || !parsed.data.choices[0]) {
      throw new KimiApiError(
        "Kimi returned an unexpected Chat Completions response shape.",
        "KIMI_INVALID_RESPONSE",
        status,
      )
    }
    const choice = parsed.data.choices[0]
    return { payload, model: parsed.data.model ?? this.model, choice }
  }

  private async requestDirect(input: PlatformRequest, signal: AbortSignal) {
    const completion = await this.requestCompletion(
      [{ role: "user", content: input.prompt.trim() }],
      signal,
    )
    const answer = completion.choice.message.content?.trim()
    if (!answer) {
      throw new KimiApiError(
        "Kimi returned an empty answer.",
        "KIMI_EMPTY_RESPONSE",
      )
    }
    return {
      productOrModel: completion.model,
      answer,
      citations: [],
      raw: completion.payload,
      sampledAt: new Date(),
    }
  }

  private async requestSearch(input: PlatformRequest, signal: AbortSignal) {
    const toolsResponse = await this.requestJson(
      `/formulas/${this.searchFormula}/tools`,
      { method: "GET" },
      signal,
    )
    const parsedTools = formulaToolsSchema.safeParse(toolsResponse.payload)
    if (!parsedTools.success) {
      throw new KimiApiError(
        "Kimi returned an unexpected Formula tools response shape.",
        "KIMI_INVALID_RESPONSE",
        toolsResponse.status,
      )
    }

    const messages: unknown[] = [
      { role: "user", content: buildMonitoringPrompt(input.prompt) },
    ]
    const citations = new Map<string, { url: string; title?: string }>()
    const completions: unknown[] = []
    const fibers: unknown[] = []
    let toolRounds = 0
    let responseModel = this.model

    while (true) {
      const completion = await this.requestCompletion(
        messages,
        signal,
        parsedTools.data.tools,
        toolRounds === 0 ? "required" : "auto",
      )
      completions.push(completion.payload)
      responseModel = completion.model

      const toolCalls = completion.choice.message.tool_calls ?? []
      if (toolCalls.length === 0) {
        const answer = completion.choice.message.content?.trim()
        if (!answer) {
          throw new KimiApiError(
            "Kimi returned an empty search answer.",
            "KIMI_EMPTY_RESPONSE",
          )
        }
        collectCitations(answer, citations)
        return {
          productOrModel: responseModel,
          answer,
          citations: [...citations.values()],
          raw: {
            formula: this.searchFormula,
            tools: toolsResponse.payload,
            completions,
            fibers,
          },
          sampledAt: new Date(),
        }
      }

      if (toolRounds >= this.maxToolRounds) {
        throw new KimiApiError(
          `Kimi exceeded ${this.maxToolRounds} web search tool rounds.`,
          "KIMI_TOOL_LIMIT",
        )
      }
      toolRounds += 1
      messages.push(completion.choice.message)

      for (const toolCall of toolCalls) {
        const fiber = await this.requestJson(
          `/formulas/${this.searchFormula}/fibers`,
          {
            method: "POST",
            body: JSON.stringify(toolCall.function),
          },
          signal,
        )
        fibers.push(fiber.payload)
        collectCitations(fiber.payload, citations)
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: formulaOutput(fiber.payload, fiber.status),
        })
      }
    }
  }

  async run(input: PlatformRequest): Promise<PlatformResult> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      return input.searchEnabled && input.promptMode !== "direct"
        ? await this.requestSearch(input, controller.signal)
        : await this.requestDirect(input, controller.signal)
    } catch (error) {
      if (error instanceof KimiApiError) throw error
      if (error instanceof Error && error.name === "AbortError") {
        throw new KimiApiError(
          `Kimi timed out after ${this.timeoutMs} ms.`,
          "KIMI_TIMEOUT",
        )
      }
      const detail = error instanceof Error ? `: ${error.message}` : "."
      throw new KimiApiError(
        `Kimi request failed${detail}`,
        "KIMI_NETWORK_ERROR",
      )
    } finally {
      clearTimeout(timeout)
    }
  }
}

export function createKimiAdapterFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const apiKey = env.MOONSHOT_API_KEY?.trim() || env.KIMI_API_KEY?.trim()
  if (!apiKey) return null

  return new KimiAdapter({
    apiKey,
    apiBaseUrl: env.KIMI_API_BASE_URL,
    model: env.KIMI_MODEL,
    searchFormula: env.KIMI_SEARCH_FORMULA,
    maxOutputTokens: positiveInteger(
      env.KIMI_MAX_OUTPUT_TOKENS,
      DEFAULT_KIMI_MAX_OUTPUT_TOKENS,
    ),
    maxToolRounds: positiveInteger(
      env.KIMI_MAX_TOOL_ROUNDS,
      DEFAULT_KIMI_MAX_TOOL_ROUNDS,
    ),
    timeoutMs: positiveInteger(env.KIMI_TIMEOUT_MS, DEFAULT_KIMI_TIMEOUT_MS),
  })
}
