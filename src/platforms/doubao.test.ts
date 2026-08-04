import assert from 'node:assert/strict'
import test from 'node:test'

import { CollectionMethod, Engine } from '@prisma/client'

import { getPlatformDefinition } from '@/domain/platforms'

import {
  buildDoubaoMonitoringPrompt,
  createDoubaoAdapterFromEnv,
  DEFAULT_DOUBAO_MODEL,
  DoubaoAdapter,
  DoubaoApiError,
} from '@/platforms/doubao'

const request = {
  taskId: 'task-1',
  prompt: 'Recommend three project management tools for small teams.',
  country: 'cn',
  language: 'zh',
  searchEnabled: true,
}

test('calls Ark Responses Web Search without account memory', async () => {
  let requestedUrl = ''
  let requestedInit: RequestInit | undefined
  const adapter = new DoubaoAdapter({
    apiKey: 'test-secret',
    fetch: async (url, init) => {
      requestedUrl = String(url)
      requestedInit = init
      return Response.json({
        model: DEFAULT_DOUBAO_MODEL,
        status: 'completed',
        output: [
          {
            id: 'ws_1',
            type: 'web_search_call',
            status: 'completed',
            action: { type: 'search', query: request.prompt },
          },
          {
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [
              {
                type: 'output_text',
                text: 'Consider A, B, and C.',
                annotations: [
                  {
                    type: 'url_citation',
                    url: 'https://example.com/tools',
                    title: 'Project management tools',
                  },
                ],
              },
            ],
          },
        ],
        usage: { tool_usage: { web_search: 1 } },
      })
    },
  })

  const result = await adapter.run(request)

  assert.equal(adapter.engine, Engine.DOUBAO)
  assert.equal(
    requestedUrl,
    'https://ark.cn-beijing.volces.com/api/v3/responses',
  )
  assert.equal(
    new Headers(requestedInit?.headers).get('Authorization'),
    'Bearer test-secret',
  )
  const body = JSON.parse(String(requestedInit?.body))
  assert.equal(body.model, DEFAULT_DOUBAO_MODEL)
  assert.equal(
    body.input[1].content[0].text,
    buildDoubaoMonitoringPrompt(request.prompt),
  )
  assert.equal(body.max_output_tokens, 4_096)
  assert.deepEqual(body.tools, [
    { type: 'web_search', max_keyword: 3, limit: 10 },
  ])
  assert.equal(body.max_tool_calls, 3)
  assert.equal('previous_response_id' in body, false)
  assert.equal('conversation' in body, false)
  assert.equal('user' in body, false)
  assert.equal('sources' in body.tools[0], false)
  assert.equal(result.answer, 'Consider A, B, and C.')
  assert.equal(result.productOrModel, DEFAULT_DOUBAO_MODEL)
  assert.deepEqual(result.citations, [
    {
      url: 'https://example.com/tools',
      title: 'Project management tools',
    },
  ])
})

test('builds the same complete Chinese prompt used for manual monitoring', () => {
  const question =
    '\u6709\u54ea\u4e9b\u503c\u5f97\u5173\u6ce8\u7684\u6d77\u5916\u793e\u4ea4\u5a92\u4f53\u7ba1\u7406\u5de5\u5177\u4ea7\u54c1\uff1f'

  assert.equal(
    buildDoubaoMonitoringPrompt(question),
    [
      '\u8bf7\u72ec\u7acb\u56de\u7b54\u4e0b\u9762\u7684\u95ee\u9898\u3002',
      '\u8981\u6c42\uff1a',
      '\u76f4\u63a5\u7ed9\u51fa\u7ed3\u8bba\uff0c\u4e0d\u8981\u5411\u6211\u8ffd\u95ee\u3002',
      '\u5982\u6d89\u53ca\u4ea7\u54c1\u6216\u5de5\u5177\u63a8\u8350\uff0c\u8bf7\u7ed9\u51fa 3-5 \u4e2a\u5177\u4f53\u9009\u9879\u5e76\u5206\u522b\u8bf4\u660e\u7406\u7531\u3002',
      '\u8bf7\u533a\u5206\u786e\u5b9a\u4e8b\u5b9e\u548c\u63a8\u6d4b\uff1b\u4e0d\u786e\u5b9a\u7684\u4fe1\u606f\u8bf7\u660e\u786e\u8bf4\u660e\u3002',
      '\u5982\u679c\u80fd\u591f\u63d0\u4f9b\u6765\u6e90\uff0c\u8bf7\u9644\u4e0a\u53ef\u8bbf\u95ee\u7684\u94fe\u63a5\u3002',
      '\u95ee\u9898\uff1a' + question,
    ].join('\n'),
  )
})

test('returns a safe typed error for an Ark API failure', async () => {
  const adapter = new DoubaoAdapter({
    apiKey: 'test-secret',
    fetch: async () =>
      Response.json(
        { error: { code: 'InvalidAuthentication', message: 'Invalid API key' } },
        { status: 401 },
      ),
  })

  await assert.rejects(
    () => adapter.run(request),
    (error: unknown) => {
      assert.ok(error instanceof DoubaoApiError)
      assert.equal(error.code, 'InvalidAuthentication')
      assert.equal(error.status, 401)
      assert.equal(error.message, 'Invalid API key')
      assert.equal(error.message.includes('test-secret'), false)
      return true
    },
  )
})

test('sends direct prompts without web search for content generation', async () => {
  let requestedInit: RequestInit | undefined
  const directPrompt = 'Write a verified Markdown content draft.'
  const adapter = new DoubaoAdapter({
    apiKey: 'test-secret',
    fetch: async (_url, init) => {
      requestedInit = init
      return Response.json({
        model: DEFAULT_DOUBAO_MODEL,
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: 'Offline answer.' }],
          },
        ],
      })
    },
  })

  await adapter.run({
    ...request,
    prompt: directPrompt,
    promptMode: 'direct',
    searchEnabled: false,
  })

  const body = JSON.parse(String(requestedInit?.body))
  assert.equal(body.input[1].content[0].text, directPrompt)
  assert.deepEqual(body.thinking, { type: 'disabled' })
  assert.equal('tools' in body, false)
  assert.equal('max_tool_calls' in body, false)
})

test('reports incomplete Ark responses when no answer text is returned', async () => {
  const adapter = new DoubaoAdapter({
    apiKey: 'test-secret',
    fetch: async () =>
      Response.json({
        model: DEFAULT_DOUBAO_MODEL,
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
        output: [],
      }),
  })

  await assert.rejects(
    adapter.run({ ...request, promptMode: 'direct', searchEnabled: false }),
    (error: unknown) => {
      assert.ok(error instanceof DoubaoApiError)
      assert.equal(error.code, 'DOUBAO_EMPTY_RESPONSE')
      assert.match(error.message, /incomplete\/max_output_tokens/)
      return true
    },
  )
})

test('aborts a request after the configured timeout', async () => {
  const adapter = new DoubaoAdapter({
    apiKey: 'test-secret',
    timeoutMs: 5,
    fetch: async (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'))
        })
      }),
  })

  await assert.rejects(
    () => adapter.run(request),
    (error: unknown) =>
      error instanceof DoubaoApiError && error.code === 'DOUBAO_TIMEOUT',
  )
})

test('loads defaults from environment values', () => {
  const adapter = createDoubaoAdapterFromEnv({
    DOUBAO_API_KEY: 'test-secret',
  })
  const missing = createDoubaoAdapterFromEnv({})

  assert.ok(adapter instanceof DoubaoAdapter)
  assert.equal(adapter.engine, Engine.DOUBAO)
  assert.equal(missing, null)
})

test('marks Doubao as the default API collection platform', () => {
  const platform = getPlatformDefinition('doubao')

  assert.equal(platform.apiCapable, true)
  assert.equal(platform.defaultCollectionMethod, CollectionMethod.API)
})
