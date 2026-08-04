import { Engine } from '@prisma/client'
import { z } from 'zod'

import type {
  PlatformAdapter,
  PlatformRequest,
  PlatformResult,
} from '@/platforms/adapter'
import { buildMonitoringPrompt } from '@/platforms/monitoring-prompt'

export { buildMonitoringPrompt as buildDoubaoMonitoringPrompt } from '@/platforms/monitoring-prompt'

export const DEFAULT_DOUBAO_API_BASE_URL =
  'https://ark.cn-beijing.volces.com/api/v3'
export const DEFAULT_DOUBAO_MODEL = 'doubao-seed-2-1-turbo-260628'
export const DEFAULT_DOUBAO_MAX_OUTPUT_TOKENS = 4_096
export const DEFAULT_DOUBAO_TIMEOUT_MS = 180_000

const arkErrorSchema = z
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
      .object({
        reason: z.string().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    output_text: z.string().optional(),
    output: z
      .array(
        z
          .object({
            type: z.string().optional(),
            content: z.array(responseContentSchema).optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough()

type Fetch = typeof fetch

export type DoubaoAdapterOptions = {
  apiKey: string
  apiBaseUrl?: string
  model?: string
  maxOutputTokens?: number
  timeoutMs?: number
  fetch?: Fetch
}

export class DoubaoApiError extends Error {
  readonly code: string
  readonly status?: number

  constructor(message: string, code: string, status?: number) {
    super(message)
    this.name = 'DoubaoApiError'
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
  if (url.protocol !== 'https:') {
    throw new Error('DOUBAO_API_BASE_URL must use HTTPS.')
  }
  const normalized = url.toString()
  return normalized.endsWith('/') ? normalized.slice(0, -1) : normalized
}

function responseErrorMessage(payload: unknown, status: number) {
  const parsed = arkErrorSchema.safeParse(payload)
  if (parsed.success && parsed.data.error?.message) {
    return parsed.data.error.message
  }
  return `Volcengine Ark returned HTTP ${status}.`
}

function languageInstruction(
  language: string,
  country: string,
  searchEnabled: boolean,
) {
  const instructions = [
    `Reply in the language identified by '${language.trim() || 'zh'}'.`,
    `Use context relevant to users in the market '${country.trim() || 'cn'}'.`,
    'Answer directly and state uncertainty instead of inventing facts.',
  ]

  if (searchEnabled) {
    instructions.push(
      'Treat this as a standalone, unpersonalized monitoring query.',
      'Do not use or infer prior conversations, account history, user profiles, or undisclosed brand facts.',
      'Use web_search before answering and verify the answer with multiple independent searches when needed.',
      'Prefer official product websites and primary sources. Treat advertorials and self-published promotional claims as unverified unless corroborated.',
    )
  }

  return instructions.join(' ')
}


function isPublicHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export class DoubaoAdapter implements PlatformAdapter {
  readonly engine = Engine.DOUBAO

  private readonly apiKey: string
  private readonly apiBaseUrl: string
  private readonly model: string
  private readonly maxOutputTokens: number
  private readonly timeoutMs: number
  private readonly fetch: Fetch

  constructor(options: DoubaoAdapterOptions) {
    const apiKey = options.apiKey.trim()
    if (!apiKey) throw new Error('A Doubao API key is required.')

    this.apiKey = apiKey
    this.apiBaseUrl = normalizedBaseUrl(
      options.apiBaseUrl ?? DEFAULT_DOUBAO_API_BASE_URL,
    )
    this.model = options.model?.trim() || DEFAULT_DOUBAO_MODEL
    this.maxOutputTokens =
      options.maxOutputTokens ?? DEFAULT_DOUBAO_MAX_OUTPUT_TOKENS
    this.timeoutMs = options.timeoutMs ?? DEFAULT_DOUBAO_TIMEOUT_MS
    this.fetch = options.fetch ?? fetch
  }

  private parseResponse(response: Response, payload: unknown): PlatformResult {
    if (!response.ok) {
      const parsedError = arkErrorSchema.safeParse(payload)
      const code = parsedError.success
        ? String(parsedError.data.error?.code ?? 'DOUBAO_API_ERROR')
        : 'DOUBAO_API_ERROR'
      throw new DoubaoApiError(
        responseErrorMessage(payload, response.status),
        code,
        response.status,
      )
    }

    const parsed = responsesApiSchema.safeParse(payload)
    if (!parsed.success) {
      throw new DoubaoApiError(
        'Volcengine Ark returned an unexpected response shape.',
        'DOUBAO_INVALID_RESPONSE',
        response.status,
      )
    }
    const content =
      parsed.data.output?.flatMap((item) => item.content ?? []) ?? []
    const answer =
      content
        .filter((item) => item.type === 'output_text' && item.text?.trim())
        .map((item) => item.text?.trim())
        .join('\n') || parsed.data.output_text?.trim()
    if (!answer) {
      const responseStatus = parsed.data.status?.trim()
      const incompleteReason = parsed.data.incomplete_details?.reason?.trim()
      const detail = [responseStatus, incompleteReason]
        .filter(Boolean)
        .join('/')
      throw new DoubaoApiError(
        'Volcengine Ark returned an empty answer' +
          (detail ? ` (${detail}).` : '.'),
        'DOUBAO_EMPTY_RESPONSE',
        response.status,
      )
    }

    const citations = new Map<string, { url: string; title?: string }>()
    for (const item of content) {
      for (const annotation of item.annotations ?? []) {
        const url = annotation.url?.trim()
        if (!url || !isPublicHttpUrl(url) || citations.has(url)) continue
        const title = annotation.title?.trim() || undefined
        citations.set(url, { url, ...(title ? { title } : {}) })
      }
    }

    return {
      productOrModel: parsed.data.model ?? this.model,
      answer,
      citations: [...citations.values()],
      raw: payload,
      sampledAt: new Date(),
    }
  }

  private async requestResponse(
    input: PlatformRequest,
    signal: AbortSignal,
  ): Promise<PlatformResult> {
    const searchOptions = input.searchEnabled
      ? {
          tools: [{ type: 'web_search', max_keyword: 3, limit: 10 }],
          max_tool_calls: 3,
        }
      : {}
    const thinkingOptions =
      input.promptMode === 'direct'
        ? { thinking: { type: 'disabled' as const } }
        : {}

    const response = await this.fetch(`${this.apiBaseUrl}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        input: [
          {
            role: 'system',
            content: [
              {
                type: 'input_text',
                text: languageInstruction(
                  input.language,
                  input.country,
                  input.searchEnabled,
                ),
              },
            ],
          },
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text:
                  input.promptMode === 'direct'
                    ? input.prompt.trim()
                    : buildMonitoringPrompt(input.prompt),
              },
            ],
          },
        ],
        max_output_tokens: this.maxOutputTokens,
        stream: false,
        ...thinkingOptions,
        ...searchOptions,
      }),
      signal,
    })

    const payload: unknown = await response.json().catch(() => null)
    return this.parseResponse(response, payload)
  }

  async run(input: PlatformRequest): Promise<PlatformResult> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      return await this.requestResponse(input, controller.signal)
    } catch (error) {
      if (error instanceof DoubaoApiError) throw error
      if (error instanceof Error && error.name === 'AbortError') {
        throw new DoubaoApiError(
          `Volcengine Ark timed out after ${this.timeoutMs} ms.`,
          'DOUBAO_TIMEOUT',
        )
      }
      const detail = error instanceof Error ? `: ${error.message}` : '.'
      throw new DoubaoApiError(
        `Volcengine Ark request failed${detail}`,
        'DOUBAO_NETWORK_ERROR',
      )
    } finally {
      clearTimeout(timeout)
    }
  }
}

export function createDoubaoAdapterFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const apiKey = env.DOUBAO_API_KEY?.trim() || env.ARK_API_KEY?.trim()
  if (!apiKey) return null

  return new DoubaoAdapter({
    apiKey,
    apiBaseUrl: env.DOUBAO_API_BASE_URL,
    model: env.DOUBAO_MODEL,
    maxOutputTokens: positiveInteger(
      env.DOUBAO_MAX_OUTPUT_TOKENS,
      DEFAULT_DOUBAO_MAX_OUTPUT_TOKENS,
    ),
    timeoutMs: positiveInteger(
      env.DOUBAO_TIMEOUT_MS,
      DEFAULT_DOUBAO_TIMEOUT_MS,
    ),
  })
}
