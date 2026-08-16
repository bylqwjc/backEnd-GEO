import assert from "node:assert/strict"
import test from "node:test"

import { CollectionMethod, Engine } from "@prisma/client"

import { getPlatformDefinition } from "@/domain/platforms"
import {
  createKimiAdapterFromEnv,
  DEFAULT_KIMI_MODEL,
  KimiAdapter,
  KimiApiError,
} from "@/platforms/kimi"
import { buildMonitoringPrompt } from "@/platforms/monitoring-prompt"

const request = {
  taskId: "task-kimi-1",
  prompt: "有哪些值得关注的海外社交媒体管理工具产品？",
  country: "cn",
  language: "zh",
  searchEnabled: true,
}

test("forces Formula web search with the exact copied monitoring prompt", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = []
  const adapter = new KimiAdapter({
    apiKey: "test-secret",
    fetch: async (url, init) => {
      requests.push({ url: String(url), init })
      if (requests.length === 1) {
        return Response.json({
          object: "list",
          tools: [
            {
              type: "function",
              function: {
                name: "web_search",
                description: "Search the web for information",
                parameters: {
                  type: "object",
                  properties: { query: { type: "string" } },
                  required: ["query"],
                },
              },
            },
          ],
        })
      }
      if (requests.length === 2) {
        return Response.json({
          model: DEFAULT_KIMI_MODEL,
          choices: [
            {
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                content: null,
                reasoning_content: "I need current sources.",
                tool_calls: [
                  {
                    id: "web_search:0",
                    type: "function",
                    function: {
                      name: "web_search",
                      arguments: JSON.stringify({ query: request.prompt }),
                    },
                  },
                ],
              },
            },
          ],
        })
      }
      if (requests.length === 3) {
        return Response.json({
          status: "succeeded",
          context: {
            encrypted_output:
              "----MOONSHOT ENCRYPTED BEGIN----search-result----MOONSHOT ENCRYPTED END----",
          },
        })
      }
      return Response.json({
        model: DEFAULT_KIMI_MODEL,
        choices: [
          {
            finish_reason: "stop",
            message: {
              role: "assistant",
              content:
                "可以关注 A、B 和 C。来源：[产品对比](https://example.com/tools)",
            },
          },
        ],
      })
    },
  })

  const result = await adapter.run(request)

  assert.equal(adapter.engine, Engine.KIMI)
  assert.equal(requests.length, 4)
  assert.equal(
    requests[0].url,
    "https://api.moonshot.cn/v1/formulas/moonshot/web-search:latest/tools",
  )
  assert.equal(requests[0].init?.method, "GET")

  const firstCompletion = JSON.parse(String(requests[1].init?.body))
  assert.deepEqual(firstCompletion.messages, [
    { role: "user", content: buildMonitoringPrompt(request.prompt) },
  ])
  assert.equal(firstCompletion.tool_choice, "required")
  assert.equal(firstCompletion.tools[0].function.name, "web_search")
  assert.equal("previous_response_id" in firstCompletion, false)
  assert.equal("user" in firstCompletion, false)

  const fiber = JSON.parse(String(requests[2].init?.body))
  assert.deepEqual(fiber, {
    name: "web_search",
    arguments: JSON.stringify({ query: request.prompt }),
  })

  const finalCompletion = JSON.parse(String(requests[3].init?.body))
  assert.equal(finalCompletion.tool_choice, "auto")
  assert.equal(finalCompletion.messages[1].reasoning_content, "I need current sources.")
  assert.deepEqual(finalCompletion.messages[1].tool_calls, [
    {
      id: "web_search:0",
      type: "function",
      function: {
        name: "web_search",
        arguments: JSON.stringify({ query: request.prompt }),
      },
    },
  ])
  assert.equal(finalCompletion.messages[2].role, "tool")
  assert.equal(finalCompletion.messages[2].tool_call_id, "web_search:0")
  assert.match(finalCompletion.messages[2].content, /MOONSHOT ENCRYPTED/)
  assert.equal(result.productOrModel, DEFAULT_KIMI_MODEL)
  assert.match(result.answer, /A、B 和 C/)
  assert.deepEqual(result.citations, [
    { url: "https://example.com/tools", title: "产品对比" },
  ])
})

test("sends direct prompts unchanged without loading search tools", async () => {
  let requestedUrl = ""
  let requestedInit: RequestInit | undefined
  const adapter = new KimiAdapter({
    apiKey: "test-secret",
    fetch: async (url, init) => {
      requestedUrl = String(url)
      requestedInit = init
      return Response.json({
        model: DEFAULT_KIMI_MODEL,
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: "Direct answer." },
          },
        ],
      })
    },
  })
  const prompt = "Write a verified Markdown content draft."

  await adapter.run({
    ...request,
    prompt,
    promptMode: "direct",
    searchEnabled: false,
  })

  assert.equal(requestedUrl, "https://api.moonshot.cn/v1/chat/completions")
  const body = JSON.parse(String(requestedInit?.body))
  assert.deepEqual(body.messages, [{ role: "user", content: prompt }])
  assert.equal("tools" in body, false)
  assert.equal("tool_choice" in body, false)
})

test("returns a safe typed error for a Kimi API failure", async () => {
  const adapter = new KimiAdapter({
    apiKey: "test-secret",
    fetch: async () =>
      Response.json(
        { error: { code: "invalid_authentication_error", message: "Invalid API key" } },
        { status: 401 },
      ),
  })

  await assert.rejects(
    () => adapter.run(request),
    (error: unknown) => {
      assert.ok(error instanceof KimiApiError)
      assert.equal(error.code, "invalid_authentication_error")
      assert.equal(error.status, 401)
      assert.equal(error.message, "Invalid API key")
      assert.equal(error.message.includes("test-secret"), false)
      return true
    },
  )
})

test("loads Moonshot aliases and marks Kimi as an API platform", () => {
  const moonshot = createKimiAdapterFromEnv({ MOONSHOT_API_KEY: "moonshot" })
  const alias = createKimiAdapterFromEnv({ KIMI_API_KEY: "kimi" })
  const missing = createKimiAdapterFromEnv({})
  const platform = getPlatformDefinition("kimi")

  assert.ok(moonshot instanceof KimiAdapter)
  assert.ok(alias instanceof KimiAdapter)
  assert.equal(missing, null)
  assert.equal(platform.apiCapable, true)
  assert.equal(platform.defaultCollectionMethod, CollectionMethod.API)
})
