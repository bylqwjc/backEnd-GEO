import assert from 'node:assert/strict'
import test from 'node:test'

import { isRetryableCollectionFailure } from '@/worker/processors/collect'

test('retries only transient collection failures', () => {
  assert.equal(isRetryableCollectionFailure('DOUBAO_NETWORK_ERROR', null), true)
  assert.equal(isRetryableCollectionFailure('DOUBAO_EMPTY_RESPONSE', null), true)
  assert.equal(isRetryableCollectionFailure('RATE_LIMIT', 429), true)
  assert.equal(isRetryableCollectionFailure('SERVICE_ERROR', 503), true)
  assert.equal(isRetryableCollectionFailure('DOUBAO_TIMEOUT', null), false)
  assert.equal(isRetryableCollectionFailure('ModelNotOpen', 404), false)
  assert.equal(isRetryableCollectionFailure('InvalidAuthentication', 401), false)
})
