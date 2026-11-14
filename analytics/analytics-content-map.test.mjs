import assert from 'node:assert/strict'
import test from 'node:test'
import { makeContentMap } from './analytics-content-map.mjs'

test('maps exercise IDs to Chinese titles', () => {
  assert.deepEqual(
    makeContentMap([
      { id: 'squat', name_zh: '深蹲' },
      { id: 'push-up', name_zh: '俯卧撑' },
    ]),
    { squat: '深蹲', 'push-up': '俯卧撑' },
  )
})

test('omits exercises without an ID or Chinese title', () => {
  assert.deepEqual(
    makeContentMap([
      { id: 'squat', name_zh: '深蹲' },
      { id: '', name_zh: '无效' },
      { id: 'missing-name', name_zh: '' },
    ]),
    { squat: '深蹲' },
  )
})
