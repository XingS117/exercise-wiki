import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const gunzipAsync = promisify(gunzip)
const HERE = dirname(fileURLToPath(import.meta.url))
const RANGE_MS = { '24h': 86_400_000, '7d': 604_800_000, '30d': 2_592_000_000 }
const MONTHS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' }
const SEARCH_HOSTS = ['google.', 'bing.', 'baidu.', 'sogou.', 'so.com', 'yahoo.', 'duckduckgo.']
const SOCIAL_HOSTS = ['xiaohongshu.', 'weixin.', 'weibo.', 'douyin.', 'zhihu.', 'bilibili.', 'twitter.', 'x.com', 'facebook.', 'instagram.', 'linkedin.']
const STATIC_PATH = /(?:^\/(?:assets|images|videos|fonts)\/|\/(?:favicon|logo)\.|\.(?:css|js|mjs|map|svg|png|jpe?g|gif|webp|woff2?)(?:$|\?))/i
const LOG_LINE = /^(\S+) \S+ \S+ \[([^\]]+)] "(\S+) (\S+) HTTP\/[^\"]+" \d+ \S+ "([^\"]*)" "([^\"]*)"$/

function hitCount(item) {
  return Number(item?.hits?.count ?? item?.count ?? 0)
}

function parseTimestamp(value) {
  const match = value.match(/^(\d{2})\/(\w{3})\/(\d{4}):(\d{2}:\d{2}:\d{2}) ([+-]\d{4})$/)
  if (!match || !MONTHS[match[2]]) return undefined

  const [, day, month, year, time, offset] = match
  return `${year}-${MONTHS[month]}-${day}T${time}.000${offset.slice(0, 3)}:${offset.slice(3)}`
}

export function parsePageviewLogLine(line) {
  const match = line.match(LOG_LINE)
  if (!match) return undefined

  const [, ip, rawTimestamp, method, requestUrl, , userAgent] = match
  if (method !== 'POST') return undefined

  const url = new URL(requestUrl, 'https://fitness.xingshuwen.com')
  if (url.pathname !== '/__analytics/pageview') return undefined

  const timestamp = parseTimestamp(rawTimestamp)
  const path = url.searchParams.get('path')
  if (!timestamp || !path) return undefined

  return {
    ip,
    timestamp,
    path,
    title: url.searchParams.get('title') ?? '',
    referrer: url.searchParams.get('referrer') ?? '',
    utm_source: url.searchParams.get('utm_source') ?? '',
    utm_medium: url.searchParams.get('utm_medium') ?? '',
    utm_campaign: url.searchParams.get('utm_campaign') ?? '',
    userAgent,
  }
}

export function isStaticPath(path) {
  return STATIC_PATH.test(path)
}

export function classifyChannel({ referrer = '', utm_source = '' }) {
  if (utm_source) return 'campaign'
  if (!referrer) return 'direct'

  let hostname = ''
  try {
    hostname = new URL(referrer).hostname.toLowerCase()
  } catch {
    return 'external'
  }

  if (SEARCH_HOSTS.some((host) => hostname.includes(host))) return 'search'
  if (SOCIAL_HOSTS.some((host) => hostname.includes(host))) return 'social'
  return 'external'
}

function deviceFor(userAgent = '') {
  if (isCrawlerUserAgent(userAgent)) return 'crawler'
  if (/ipad|tablet|playbook|silk/i.test(userAgent)) return 'tablet'
  if (/mobile|iphone|ipod|android/i.test(userAgent)) return 'mobile'
  return 'desktop'
}

function isCrawlerUserAgent(userAgent = '') {
  return /bot|crawler|spider|slurp|bingpreview/i.test(userAgent)
}

function browserFor(userAgent = '') {
  if (/edg\//i.test(userAgent)) return 'Edge'
  if (/firefox\//i.test(userAgent)) return 'Firefox'
  if (/chrome\//i.test(userAgent)) return 'Chrome'
  if (/safari\//i.test(userAgent)) return 'Safari'
  return 'Other'
}

function rangeWindow(range, events, now) {
  const end = new Date(now)
  if (range === 'all') {
    const earliest = events.reduce((min, event) => {
      const date = new Date(event.timestamp)
      return date < min ? date : min
    }, end)
    return { start: earliest, end, duration: Math.max(end - earliest, 0) }
  }

  const duration = RANGE_MS[range]
  if (!duration) throw new Error(`Unsupported range: ${range}`)
  return { start: new Date(end - duration), end, duration }
}

function eventsInWindow(events, start, end) {
  return events.filter((event) => {
    const time = new Date(event.timestamp)
    return time >= start && time <= end
  })
}

function sessionCount(events) {
  const sessions = new Map()
  const ordered = [...events].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))

  ordered.forEach((event) => {
    const key = `${event.ip}\u0000${event.userAgent}`
    const time = new Date(event.timestamp).getTime()
    const previous = sessions.get(key)
    if (!previous || time - previous > 1_800_000) {
      sessions.set(key, time)
      sessions.count = (sessions.count ?? 0) + 1
    } else {
      sessions.set(key, time)
    }
  })

  return sessions.count ?? 0
}

function summary(events) {
  const visitors = new Set(events.map((event) => event.ip)).size
  const visits = sessionCount(events)
  const pageviews = events.length
  return { visitors, visits, pageviews, pagesPerVisit: visits ? Number((pageviews / visits).toFixed(2)) : 0 }
}

function comparison(current, previous) {
  return Object.fromEntries(
    Object.keys(current).map((key) => {
      const value = current[key]
      const prior = previous[key]
      return [key, {
        previous: prior,
        delta: Number((value - prior).toFixed(2)),
        percent: prior ? Number((((value - prior) / prior) * 100).toFixed(1)) : null,
      }]
    }),
  )
}

function shanghaiParts(date) {
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).filter(({ type }) => type !== 'literal').map(({ type, value }) => [type, value]),
  )
}

function trend(events, range) {
  const byTime = new Map()
  events.forEach((event) => {
    const parts = shanghaiParts(new Date(event.timestamp))
    const time = range === '24h'
      ? `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:00:00+08:00`
      : `${parts.year}-${parts.month}-${parts.day}`
    const point = byTime.get(time) ?? { time, pageviews: 0, visitorIds: new Set() }
    point.pageviews += 1
    point.visitorIds.add(event.ip)
    byTime.set(time, point)
  })

  return {
    unit: range === '24h' ? 'hour' : 'day',
    points: [...byTime.values()]
      .sort((a, b) => a.time.localeCompare(b.time))
      .map(({ time, pageviews, visitorIds }) => ({ time, pageviews, visitors: visitorIds.size })),
  }
}

function ranked(values, max = 8) {
  return [...values.entries()]
    .map(([key, value]) => ({ ...value, key }))
    .sort((a, b) => b.pageviews - a.pageviews || a.key.localeCompare(b.key))
    .slice(0, max)
}

function channelList(events) {
  const groups = new Map()
  events.forEach((event) => {
    const channel = classifyChannel(event)
    const group = groups.get(channel) ?? { pageviews: 0, visitorIds: new Set() }
    group.pageviews += 1
    group.visitorIds.add(event.ip)
    groups.set(channel, group)
  })
  const total = events.length || 1

  return ranked(groups, 8).map(({ key, pageviews, visitorIds }) => ({
    channel: key,
    pageviews,
    visitors: visitorIds.size,
    percent: Number(((pageviews / total) * 100).toFixed(1)),
  }))
}

function contentList(events, contentMap) {
  const groups = new Map()
  events.filter((event) => !isStaticPath(event.path)).forEach((event) => {
    const group = groups.get(event.path) ?? { pageviews: 0, visitorIds: new Set(), title: event.title }
    group.pageviews += 1
    group.visitorIds.add(event.ip)
    if (!group.title && event.title) group.title = event.title
    groups.set(event.path, group)
  })

  return ranked(groups).map(({ key: path, pageviews, visitorIds, title }) => {
    const exerciseId = path.match(/^\/exercise\/([^/]+)$/)?.[1]
    const resolvedTitle = exerciseId ? (contentMap[exerciseId] ?? title ?? path) : (title || path)
    return { path, title: resolvedTitle, pageviews, visitors: visitorIds.size }
  })
}

function deviceList(events) {
  const groups = new Map()
  events.forEach((event) => {
    const device = deviceFor(event.userAgent)
    const group = groups.get(device) ?? { pageviews: 0, visitorIds: new Set(), browsers: new Map() }
    group.pageviews += 1
    group.visitorIds.add(event.ip)
    const browser = browserFor(event.userAgent)
    group.browsers.set(browser, (group.browsers.get(browser) ?? 0) + 1)
    groups.set(device, group)
  })
  const total = events.length || 1

  return ranked(groups, 4).map(({ key: device, pageviews, visitorIds, browsers }) => ({
    device,
    pageviews,
    visitors: visitorIds.size,
    percent: Number(((pageviews / total) * 100).toFixed(1)),
    browsers: [...browsers.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
  }))
}

function healthData(goaccess, current, previous, crawlerPageviews) {
  const general = goaccess?.general ?? {}
  const notFound = (goaccess?.not_found?.data ?? []).slice(0, 8).map((item) => ({ path: item.data, count: hitCount(item) }))
  const statusCodes = (goaccess?.status_codes?.data ?? []).map((item) => ({ code: item.data, count: hitCount(item) }))
  const crawlerRequests = (goaccess?.browsers?.data ?? [])
    .filter((item) => isCrawlerUserAgent(item.data ?? ''))
    .reduce((total, item) => total + hitCount(item), 0)
  const alerts = []
  const notFoundCount = Number(general.unique_not_found ?? 0)

  if (notFoundCount > 0) alerts.push({ kind: 'not_found', count: notFoundCount, message: `${notFoundCount} 个 404 请求需要检查` })
  if (crawlerRequests > Math.max(current.pageviews, 10)) alerts.push({ kind: 'crawler', count: crawlerRequests, message: `爬虫请求高于页面浏览` })
  if (previous.visitors >= 20 && current.visitors < previous.visitors * 0.5) {
    alerts.push({ kind: 'traffic_drop', count: current.visitors, message: '访客较上一周期下降超过 50%' })
  }

  return {
    alerts,
    notFound,
    statusCodes,
    crawlerRequests,
    crawlerPageviews,
    failedRequests: Number(general.failed_requests ?? 0),
  }
}

export function buildDashboardSnapshot({ events = [], goaccess = {}, contentMap = {}, range, now = new Date() }) {
  const window = rangeWindow(range, events, now)
  const currentWindowEvents = eventsInWindow(events, window.start, window.end)
  const currentEvents = currentWindowEvents.filter((event) => !isCrawlerUserAgent(event.userAgent))
  const previousEvents = range === 'all'
    ? []
    : eventsInWindow(events, new Date(window.start - window.duration), window.start)
  const humanPreviousEvents = previousEvents.filter((event) => !isCrawlerUserAgent(event.userAgent))
  const overview = summary(currentEvents)
  const previous = summary(humanPreviousEvents)

  return {
    meta: { site: 'fitness', range, updatedAt: new Date(now).toISOString(), stale: false, timezone: 'Asia/Shanghai' },
    overview: { ...overview, comparison: comparison(overview, previous) },
    trend: trend(currentEvents, range),
    channels: channelList(currentEvents),
    content: contentList(currentEvents, contentMap),
    devices: deviceList(currentEvents),
    health: healthData(goaccess, overview, previous, currentWindowEvents.length - currentEvents.length),
  }
}

async function readEventLog(logPath) {
  const folder = dirname(logPath)
  const filename = basename(logPath)
  const files = (await readdir(folder))
    .filter((name) => name === filename || name.startsWith(`${filename}.`))
    .sort()
  const contents = await Promise.all(files.map(async (name) => {
    const source = join(folder, name)
    const bytes = await readFile(source)
    return name.endsWith('.gz') ? (await gunzipAsync(bytes)).toString('utf8') : bytes.toString('utf8')
  }))
  return contents.flatMap((content) => content.split(/\r?\n/).map(parsePageviewLogLine).filter(Boolean))
}

function getArgument(args, name) {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

async function writeSnapshot(target, snapshot) {
  await mkdir(dirname(target), { recursive: true })
  const temporary = `${target}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`)
  await rename(temporary, target)
}

async function main() {
  const args = process.argv.slice(2)
  const reportsDir = getArgument(args, '--reports-dir')
  const eventsLog = getArgument(args, '--events-log')
  const contentMapPath = getArgument(args, '--content-map')
  const site = getArgument(args, '--site')
  const range = getArgument(args, '--range')

  if (!reportsDir || !eventsLog || !contentMapPath || !site || !range) {
    throw new Error('Usage: analytics-dashboard-data.mjs --reports-dir <dir> --events-log <file> --content-map <file> --site <site> --range <24h|7d|30d|all>')
  }

  const goaccessName = range === 'all' ? `${site}.json` : `${site}.${range}.json`
  const [events, goaccessText, contentMapText] = await Promise.all([
    readEventLog(eventsLog),
    readFile(resolve(reportsDir, goaccessName), 'utf8'),
    readFile(contentMapPath, 'utf8'),
  ])
  const snapshot = buildDashboardSnapshot({ events, goaccess: JSON.parse(goaccessText), contentMap: JSON.parse(contentMapText), range })
  const target = resolve(reportsDir, 'dashboard', `${site}.${range}.json`)
  await writeSnapshot(target, snapshot)
  console.log(`Wrote ${target}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
