import assert from 'node:assert/strict'
import test from 'node:test'

import { DetectionTaskStatus, Engine } from '@prisma/client'

import {
  effectiveSearchEnabled,
  isRetryableCollectionFailure,
  isRunnableCollectionStatus,
} from '@/worker/processors/collect'

test('retries only transient collection failures', () => {
  assert.equal(isRetryableCollectionFailure('DOUBAO_NETWORK_ERROR', null), true)
  assert.equal(isRetryableCollectionFailure('DOUBAO_EMPTY_RESPONSE', null), true)
  assert.equal(isRetryableCollectionFailure('DEEPSEEK_NETWORK_ERROR', null), true)
  assert.equal(isRetryableCollectionFailure('DEEPSEEK_EMPTY_RESPONSE', null), true)
  assert.equal(isRetryableCollectionFailure('KIMI_NETWORK_ERROR', null), true)
  assert.equal(isRetryableCollectionFailure('KIMI_EMPTY_RESPONSE', null), true)
  assert.equal(isRetryableCollectionFailure('KIMI_EMPTY_SEARCH_RESPONSE', null), true)
  assert.equal(isRetryableCollectionFailure('RATE_LIMIT', 429), true)
  assert.equal(isRetryableCollectionFailure('SERVICE_ERROR', 503), true)
  assert.equal(isRetryableCollectionFailure('DOUBAO_TIMEOUT', null), false)
  assert.equal(isRetryableCollectionFailure('ModelNotOpen', 404), false)
  assert.equal(isRetryableCollectionFailure('InvalidAuthentication', 401), false)
})
test('forces web search for DeepSeek and Kimi monitoring tasks', () => {
  assert.equal(effectiveSearchEnabled(Engine.DEEPSEEK, false), true)
  assert.equal(effectiveSearchEnabled(Engine.KIMI, false), true)
  assert.equal(effectiveSearchEnabled(Engine.DOUBAO, true), true)
  assert.equal(effectiveSearchEnabled(Engine.DOUBAO, false), false)
})
test('only queued collection attempts can claim a task', () => {
  assert.equal(isRunnableCollectionStatus(DetectionTaskStatus.QUEUED), true)
  assert.equal(isRunnableCollectionStatus(DetectionTaskStatus.RETRYING), true)
  assert.equal(isRunnableCollectionStatus(DetectionTaskStatus.ANALYZED), false)
})
