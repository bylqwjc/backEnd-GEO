import assert from 'node:assert/strict'
import test from 'node:test'

import { CollectionMethod, Engine } from '@prisma/client'

import { getPlatformDefinition } from '@/domain/platforms'

import {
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
  assert.equal(body.input[1].content[0].text, request.prompt)
  assert.equal(body.max_output_tokens, 1_200)
  assert.deepEqual(body.tools, [
    { type: 'web_search', max_keyword: 1, limit: 10 },
  ])
  assert.equal(body.max_tool_calls, 1)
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

test('omits web search tools when search is disabled', async () => {
  let requestedInit: RequestInit | undefined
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

  await adapter.run({ ...request, searchEnabled: false })

  const body = JSON.parse(String(requestedInit?.body))
  assert.equal('tools' in body, false)
  assert.equal('max_tool_calls' in body, false)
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
