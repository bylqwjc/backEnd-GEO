import assert from "node:assert/strict"
import test from "node:test"

import { CollectionMethod, Engine } from "@prisma/client"

import { getPlatformDefinition } from "@/domain/platforms"
import { buildMonitoringPrompt } from "@/platforms/monitoring-prompt"
import {
  createDeepSeekAdapterFromEnv,
  DEFAULT_DEEPSEEK_API_BASE_URL,
  DEFAULT_DEEPSEEK_MODEL,
  DEFAULT_DEEPSEEK_SEARCH_MODEL,
  DeepSeekAdapter,
  DeepSeekApiError,
} from "@/platforms/deepseek"

const request = {
  taskId: "task-1",
  prompt: "\u6709\u54ea\u4e9b\u503c\u5f97\u5173\u6ce8\u7684\u6d77\u5916\u793e\u4ea4\u5a92\u4f53\u7ba1\u7406\u5de5\u5177\u4ea7\u54c1\uff1f",
  country: "cn",
  language: "zh",
  searchEnabled: true,
} as const

test("uses official Responses Web Search with the exact monitoring prompt", async () => {
  let requestedUrl = ""
  let requestedInit: RequestInit | undefined
  const adapter = new DeepSeekAdapter({
    apiKey: "test-secret",
    fetch: async (url, init) => {
      requestedUrl = String(url)
      requestedInit = init
      return Response.json({
        model: DEFAULT_DEEPSEEK_SEARCH_MODEL,
        status: "completed",
        output: [
          {
            id: "ws_1",
            type: "web_search_call",
            status: "completed",
            action: { type: "search", query: request.prompt },
          },
          {
            id: "msg_1",
            type: "message",
            role: "assistant",
            status: "completed",
            content: [
              {
                type: "output_text",
                text: "DeepSeek search answer. Fallback: https://example.com/fallback",
                annotations: [
                  {
                    type: "url_citation",
                    url: "https://example.com/source",
                    title: "Example source",
                  },
                ],
              },
            ],
          },
        ],
      })
    },
  })

  const result = await adapter.run(request)
  const headers = new Headers(requestedInit?.headers)
  const body = JSON.parse(String(requestedInit?.body))

  assert.equal(adapter.engine, Engine.DEEPSEEK)
  assert.equal(requestedUrl, DEFAULT_DEEPSEEK_API_BASE_URL + "/responses")
  assert.equal(headers.get("authorization"), "Bearer test-secret")
  assert.equal(body.model, DEFAULT_DEEPSEEK_SEARCH_MODEL)
  assert.equal(body.input, buildMonitoringPrompt(request.prompt))
  assert.deepEqual(body.tools, [{ type: "web_search" }])
  assert.deepEqual(body.tool_choice, { type: "web_search" })
  assert.equal(body.max_output_tokens, 4_096)
  assert.equal(body.stream, false)
  assert.equal("messages" in body, false)
  assert.equal("instructions" in body, false)
  assert.equal("previous_response_id" in body, false)
  assert.equal(result.answer, "DeepSeek search answer. Fallback: https://example.com/fallback")
  assert.equal(result.productOrModel, DEFAULT_DEEPSEEK_SEARCH_MODEL)
  assert.deepEqual(result.citations, [
    {
      url: "https://example.com/source",
      title: "Example source",
    },
    {
      url: "https://example.com/fallback",
    },
  ])
})

test("sends direct generation prompts unchanged", async () => {
  let requestedInit: RequestInit | undefined
  const adapter = new DeepSeekAdapter({
    apiKey: "test-secret",
    fetch: async (_url, init) => {
      requestedInit = init
      return Response.json({
        model: DEFAULT_DEEPSEEK_MODEL,
        choices: [{ message: { content: "Draft." } }],
      })
    },
  })

  await adapter.run({
    ...request,
    prompt: "Write a verified Markdown draft.",
    promptMode: "direct",
  })

  const body = JSON.parse(String(requestedInit?.body))
  assert.equal(body.messages[0].role, "system")
  assert.equal(body.messages[1].content, "Write a verified Markdown draft.")
})

test("returns a safe typed DeepSeek API error", async () => {
  const adapter = new DeepSeekAdapter({
    apiKey: "test-secret",
    fetch: async () =>
      Response.json(
        { error: { code: "invalid_request_error", message: "Invalid model." } },
        { status: 400 },
      ),
  })

  await assert.rejects(adapter.run(request), (error: unknown) => {
    assert.ok(error instanceof DeepSeekApiError)
    assert.equal(error.code, "invalid_request_error")
    assert.equal(error.status, 400)
    assert.equal(error.message, "Invalid model.")
    return true
  })
})

test("reports empty DeepSeek completion responses", async () => {
  const adapter = new DeepSeekAdapter({
    apiKey: "test-secret",
    fetch: async () =>
      Response.json({
        model: DEFAULT_DEEPSEEK_MODEL,
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        output: [],
      }),
  })

  await assert.rejects(adapter.run(request), (error: unknown) => {
    assert.ok(error instanceof DeepSeekApiError)
    assert.equal(error.code, "DEEPSEEK_EMPTY_RESPONSE")
    assert.match(error.message, /incomplete\/max_output_tokens/)
    return true
  })
})

test("aborts DeepSeek requests after the configured timeout", async () => {
  const adapter = new DeepSeekAdapter({
    apiKey: "test-secret",
    timeoutMs: 5,
    fetch: async (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"))
        })
      }),
  })

  await assert.rejects(
    () => adapter.run(request),
    (error: unknown) =>
      error instanceof DeepSeekApiError && error.code === "DEEPSEEK_TIMEOUT",
  )
})

test("creates the DeepSeek adapter from environment configuration", () => {
  const adapter = createDeepSeekAdapterFromEnv({
    DEEPSEEK_API_KEY: "test-secret",
  })
  const missing = createDeepSeekAdapterFromEnv({})

  assert.ok(adapter instanceof DeepSeekAdapter)
  assert.equal(adapter.engine, Engine.DEEPSEEK)
  assert.equal(missing, null)
})

test("marks DeepSeek as an API collection platform", () => {
  const platform = getPlatformDefinition("deepseek")

  assert.equal(platform.engine, Engine.DEEPSEEK)
  assert.equal(platform.apiCapable, true)
  assert.equal(platform.defaultCollectionMethod, CollectionMethod.API)
})
