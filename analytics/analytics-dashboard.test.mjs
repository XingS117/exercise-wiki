import assert from 'node:assert/strict'
import test from 'node:test'
import { closestTrendPoint, escapeHtml, formatDelta, formatTrendLabel, displayContentTitle } from './analytics-dashboard.js'

test('formats positive, negative, and unavailable period deltas', () => {
  assert.equal(formatDelta(18.2), '+18.2%')
  assert.equal(formatDelta(-4), '-4.0%')
  assert.equal(formatDelta(null), '无对比数据')
})

test('selects the closest trend point for a pointer position', () => {
  const points = [{ x: 0, time: 'a' }, { x: 100, time: 'b' }, { x: 200, time: 'c' }]

  assert.equal(closestTrendPoint(points, 138).time, 'b')
  assert.equal(closestTrendPoint(points, 178).time, 'c')
})

test('never uses a static resource path as a content title', () => {
  assert.equal(displayContentTitle({ path: '/assets/index.js', title: '' }), '未命名页面')
  assert.equal(displayContentTitle({ path: '/exercise/squat', title: '深蹲' }), '深蹲')
})

test('escapes metric labels before placing them in dashboard markup', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
})

test('uses hour labels for the 24 hour traffic trend', () => {
  assert.equal(formatTrendLabel('2026-08-05T09:00:00+08:00', 'hour'), '09:00')
  assert.equal(formatTrendLabel('2026-08-05', 'day'), '08/05')
})
