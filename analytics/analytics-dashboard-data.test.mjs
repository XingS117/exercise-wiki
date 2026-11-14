import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDashboardSnapshot,
  classifyChannel,
  isStaticPath,
  parsePageviewLogLine,
} from './analytics-dashboard-data.mjs'

test('classifies direct, search, social, campaign, and external traffic', () => {
  assert.equal(classifyChannel({ referrer: '' }), 'direct')
  assert.equal(classifyChannel({ referrer: 'https://www.google.com/search?q=squat' }), 'search')
  assert.equal(classifyChannel({ referrer: 'https://www.xiaohongshu.com/explore/abc' }), 'social')
  assert.equal(classifyChannel({ referrer: '', utm_source: 'newsletter' }), 'campaign')
  assert.equal(classifyChannel({ referrer: 'https://example.com/article' }), 'external')
})

test('recognizes static assets that must not appear in content rankings', () => {
  assert.equal(isStaticPath('/assets/index-a1.js'), true)
  assert.equal(isStaticPath('/logo.svg'), true)
  assert.equal(isStaticPath('/exercise/squat'), false)
})

test('excludes crawler pageviews from human traffic metrics', () => {
  const now = new Date('2026-08-05T00:00:00.000+08:00')
  const events = [
    {
      ip: '198.51.100.1', timestamp: '2026-08-04T12:00:00.000+08:00', path: '/', title: '动作百科',
      referrer: '', utm_source: '', utm_medium: '', utm_campaign: '', userAgent: 'Mozilla/5.0 (Windows NT 10.0)',
    },
    {
      ip: '198.51.100.2', timestamp: '2026-08-04T12:01:00.000+08:00', path: '/exercise/squat', title: '深蹲',
      referrer: 'https://www.baidu.com/s?wd=squat', utm_source: '', utm_medium: '', utm_campaign: '', userAgent: 'Mozilla/5.0 (compatible; Baiduspider-render/2.0; +http://www.baidu.com/search/spider.html)',
    },
  ]

  const snapshot = buildDashboardSnapshot({ events, range: '24h', now })

  assert.equal(snapshot.overview.visitors, 1)
  assert.equal(snapshot.overview.visits, 1)
  assert.equal(snapshot.overview.pageviews, 1)
  assert.deepEqual(snapshot.trend.points.map(({ pageviews, visitors }) => ({ pageviews, visitors })), [{ pageviews: 1, visitors: 1 }])
  assert.deepEqual(snapshot.channels.map(({ channel, pageviews }) => ({ channel, pageviews })), [{ channel: 'direct', pageviews: 1 }])
  assert.equal(snapshot.content.some((item) => item.path === '/exercise/squat'), false)
  assert.deepEqual(snapshot.devices.map(({ device, pageviews }) => ({ device, pageviews })), [{ device: 'desktop', pageviews: 1 }])
})

test('counts spider user agents in crawler health requests', () => {
  const snapshot = buildDashboardSnapshot({
    events: [],
    goaccess: {
      general: {},
      browsers: { data: [{ data: 'Baiduspider-render/2.0', hits: { count: 7 } }] },
    },
    range: '24h',
    now: new Date('2026-08-05T00:00:00.000+08:00'),
  })

  assert.equal(snapshot.health.crawlerRequests, 7)
})

test('parses the dedicated Nginx pageview access log line', () => {
  const event = parsePageviewLogLine(
    '203.0.113.9 - - [04/Aug/2026:12:30:00 +0800] "POST /__analytics/pageview?path=%2Fexercise%2Fsquat&title=%E6%B7%B1%E8%B9%B2&referrer=https%3A%2F%2Fwww.google.com%2F HTTP/1.1" 204 0 "-" "Mozilla/5.0 (iPhone)"',
  )

  assert.deepEqual(event, {
    ip: '203.0.113.9',
    timestamp: '2026-08-04T12:30:00.000+08:00',
    path: '/exercise/squat',
    title: '深蹲',
    referrer: 'https://www.google.com/',
    utm_source: '',
    utm_medium: '',
    utm_campaign: '',
    userAgent: 'Mozilla/5.0 (iPhone)',
  })
})

test('builds a public snapshot without visitor IPs or static assets', () => {
  const now = new Date('2026-08-05T00:00:00.000+08:00')
  const events = [
    {
      ip: '198.51.100.1', timestamp: '2026-08-04T12:00:00.000+08:00', path: '/', title: '动作百科',
      referrer: '', utm_source: '', utm_medium: '', utm_campaign: '', userAgent: 'Mozilla/5.0 (iPhone)',
    },
    {
      ip: '198.51.100.1', timestamp: '2026-08-04T12:05:00.000+08:00', path: '/exercise/squat', title: '深蹲',
      referrer: 'https://www.google.com/search?q=squat', utm_source: '', utm_medium: '', utm_campaign: '', userAgent: 'Mozilla/5.0 (iPhone)',
    },
    {
      ip: '198.51.100.2', timestamp: '2026-08-04T13:00:00.000+08:00', path: '/assets/index.js', title: '',
      referrer: '', utm_source: '', utm_medium: '', utm_campaign: '', userAgent: 'Mozilla/5.0 (Windows NT 10.0)',
    },
  ]
  const goaccess = {
    general: { unique_not_found: 3, failed_requests: 3 },
    not_found: { data: [{ data: '/old-link', hits: { count: 3 } }] },
    status_codes: { data: [{ data: '404', hits: { count: 3 } }] },
    browsers: { data: [] },
  }

  const snapshot = buildDashboardSnapshot({ events, goaccess, contentMap: { squat: '深蹲' }, range: '24h', now })

  assert.equal(snapshot.overview.visitors, 2)
  assert.equal(snapshot.overview.pageviews, 3)
  assert.equal(snapshot.content.find((item) => item.path === '/exercise/squat')?.title, '深蹲')
  assert.equal(snapshot.content.some((item) => item.path.startsWith('/assets/')), false)
  assert.equal(JSON.stringify(snapshot).includes('198.51.100.'), false)
  assert.equal(snapshot.health.alerts[0].kind, 'not_found')
})
