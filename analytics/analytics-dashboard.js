const RANGE_FILES = {
  '24h': 'reports/dashboard/fitness.24h.json',
  '7d': 'reports/dashboard/fitness.7d.json',
  '30d': 'reports/dashboard/fitness.30d.json',
  all: 'reports/dashboard/fitness.all.json',
}

export function formatDelta(percent) {
  if (percent === null || percent === undefined || Number.isNaN(percent)) return '无对比数据'
  return `${percent >= 0 ? '+' : ''}${Number(percent).toFixed(1)}%`
}

export function closestTrendPoint(points, x) {
  return points.reduce((closest, point) => (
    Math.abs(point.x - x) < Math.abs(closest.x - x) ? point : closest
  ))
}

export function displayContentTitle(item) {
  if (!item?.title || /(?:^\/(?:assets|images|videos|fonts)\/|\/(?:favicon|logo)\.|\.(?:css|js|mjs|map|svg|png|jpe?g|gif|webp|woff2?)(?:$|\?))/i.test(item.path ?? '')) {
    return '未命名页面'
  }
  return item.title
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function formatNumber(value, digits = 0) {
  return Number(value ?? 0).toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: digits })
}

export function formatTrendLabel(value, unit) {
  if (unit === 'hour') return value.slice(11, 16)
  return value.slice(5, 10).replace('-', '/')
}

function metricCard(label, value, comparison, hint, digits = 0) {
  const direction = comparison?.percent === null || comparison?.percent === undefined
    ? 'neutral'
    : comparison.percent >= 0 ? 'up' : 'down'
  return `<article class="metric-card">
    <span class="metric-card__label">${label}</span>
    <strong class="metric-card__value">${formatNumber(value, digits)}</strong>
    <span class="metric-card__delta metric-card__delta--${direction}">${formatDelta(comparison?.percent)}</span>
    <span class="metric-card__hint">${hint}</span>
  </article>`
}

function listRows(items, renderItem, empty = '暂无数据') {
  if (!items?.length) return `<p class="empty-state">${empty}</p>`
  return `<ol class="rank-list">${items.map(renderItem).join('')}</ol>`
}

function chartSvg(points, unit) {
  const width = 960
  const height = 244
  const padding = { top: 18, right: 16, bottom: 28, left: 38 }
  const innerWidth = width - padding.left - padding.right
  const innerHeight = height - padding.top - padding.bottom
  const maxValue = Math.max(...points.flatMap((point) => [point.pageviews, point.visitors]), 1)
  const coordinates = points.map((point, index) => ({
    ...point,
    x: padding.left + (points.length === 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth),
    viewsY: padding.top + innerHeight - (point.pageviews / maxValue) * innerHeight,
    visitorsY: padding.top + innerHeight - (point.visitors / maxValue) * innerHeight,
  }))
  const path = (key) => coordinates.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point[key]}`).join(' ')
  const labels = coordinates.filter((_, index) => index % Math.max(1, Math.ceil(coordinates.length / 6)) === 0)

  return {
    coordinates,
    markup: `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="访客与页面浏览趋势">
      <line class="chart-grid" x1="${padding.left}" x2="${width - padding.right}" y1="${padding.top}" y2="${padding.top}" />
      <line class="chart-grid" x1="${padding.left}" x2="${width - padding.right}" y1="${padding.top + innerHeight / 2}" y2="${padding.top + innerHeight / 2}" />
      <line class="chart-axis" x1="${padding.left}" x2="${width - padding.right}" y1="${padding.top + innerHeight}" y2="${padding.top + innerHeight}" />
      <text class="chart-value" x="${padding.left - 8}" y="${padding.top + 4}" text-anchor="end">${formatNumber(maxValue)}</text>
      <text class="chart-value" x="${padding.left - 8}" y="${padding.top + innerHeight / 2 + 4}" text-anchor="end">${formatNumber(maxValue / 2)}</text>
      <path class="chart-line chart-line--views" d="${path('viewsY')}" />
      <path class="chart-line chart-line--visitors" d="${path('visitorsY')}" />
      ${coordinates.map((point, index) => `<circle class="chart-hit" data-point="${index}" tabindex="0" cx="${point.x}" cy="${point.visitorsY}" r="10" aria-label="${point.time}" />`).join('')}
      ${labels.map((point) => `<text class="chart-label" x="${point.x}" y="${height - 7}" text-anchor="middle">${formatTrendLabel(point.time, unit)}</text>`).join('')}
    </svg>`,
  }
}

function renderTrend(data) {
  const chart = document.querySelector('#trend-chart')
  const title = document.querySelector('#trend-title')
  const points = data.trend?.points ?? []
  const unit = data.trend?.unit ?? 'day'

  title.textContent = unit === 'hour' ? '今天的流量节奏' : '流量趋势'
  if (!points.length) {
    chart.innerHTML = '<p class="empty-state">这个时间范围还没有页面浏览数据。</p>'
    return
  }

  const chartData = chartSvg(points, unit)
  chart.innerHTML = `${chartData.markup}<div class="trend-tooltip" id="trend-tooltip" hidden></div>`
  const tooltip = document.querySelector('#trend-tooltip')
  const showPoint = (point, relativeX) => {
    tooltip.hidden = false
    tooltip.style.left = `${Math.max(8, Math.min(relativeX, chart.clientWidth - 172))}px`
    tooltip.innerHTML = `<strong>${formatTrendLabel(point.time, unit)}</strong><span>访客 ${formatNumber(point.visitors)}</span><span>页面浏览 ${formatNumber(point.pageviews)}</span>`
  }
  const svg = chart.querySelector('svg')

  svg.addEventListener('pointermove', (event) => {
    const rect = svg.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * 960
    showPoint(closestTrendPoint(chartData.coordinates, x), event.clientX - rect.left)
  })
  svg.addEventListener('pointerleave', () => { tooltip.hidden = true })
  chart.querySelectorAll('.chart-hit').forEach((node) => {
    node.addEventListener('focus', () => {
      const point = chartData.coordinates[Number(node.dataset.point)]
      showPoint(point, (point.x / 960) * chart.clientWidth)
    })
    node.addEventListener('keydown', (event) => {
      const pointIndex = Number(node.dataset.point)
      const nextIndex = event.key === 'ArrowRight' ? pointIndex + 1 : event.key === 'ArrowLeft' ? pointIndex - 1 : pointIndex
      if (nextIndex >= 0 && nextIndex < chartData.coordinates.length && nextIndex !== pointIndex) {
        event.preventDefault()
        chart.querySelector(`[data-point="${nextIndex}"]`).focus()
      }
    })
  })
}

function renderPanels(data) {
  document.querySelector('#channels').innerHTML = listRows(data.channels, (item) => `<li>
    <span class="rank-list__name">${{ direct: '直接访问', search: '搜索引擎', social: '社交 / 推广', campaign: '活动链接', external: '外部链接' }[item.channel] ?? item.channel}</span>
    <span class="rank-list__bar"><i style="width:${item.percent}%"></i></span>
    <strong>${item.percent}%</strong>
  </li>`)
  document.querySelector('#content').innerHTML = listRows(data.content, (item) => `<li>
    <span class="rank-list__name" title="${escapeHtml(displayContentTitle(item))}">${escapeHtml(displayContentTitle(item))}</span>
    <span class="rank-list__bar"><i style="width:${Math.min(100, item.pageviews / Math.max(data.content[0]?.pageviews ?? 1, 1) * 100)}%"></i></span>
    <strong>${formatNumber(item.pageviews)}</strong>
  </li>`, '暂无可展示的内容页面')
  document.querySelector('#devices').innerHTML = listRows(data.devices, (item) => `<li>
    <span class="rank-list__name">${{ mobile: '移动端', desktop: '桌面端', tablet: '平板', crawler: '爬虫' }[item.device] ?? item.device}</span>
    <span class="rank-list__bar"><i style="width:${item.percent}%"></i></span>
    <strong>${item.percent}%</strong>
  </li>`)
}

function renderHealth(data) {
  const strip = document.querySelector('#health-strip')
  const alerts = data.health?.alerts ?? []
  strip.hidden = alerts.length === 0
  if (!alerts.length) return
  document.querySelector('#health-message').textContent = alerts.map((alert) => alert.message).join('；')
  const details = data.health.notFound?.length
    ? `重点路径：${data.health.notFound.slice(0, 2).map((item) => `${item.path} (${item.count})`).join('、')}`
    : '近期错误会按路径在此展示。'
  const crawlerPageviews = Number(data.health.crawlerPageviews ?? 0)
  document.querySelector('#health-detail').textContent = crawlerPageviews
    ? `${details}；已排除 ${formatNumber(crawlerPageviews)} 次爬虫页面浏览`
    : details
}

function renderDashboard(data) {
  const overview = data.overview ?? {}
  const comparison = overview.comparison ?? {}
  document.querySelector('#kpis').innerHTML = [
    metricCard('估算访客', overview.visitors, comparison.visitors, '已排除已识别爬虫'),
    metricCard('估算访问', overview.visits, comparison.visits, '真人事件，30 分钟无活动后重新计次'),
    metricCard('真人页面浏览', overview.pageviews, comparison.pageviews, '不包含爬虫、图片和脚本'),
    metricCard('每次访问浏览', overview.pagesPerVisit, comparison.pagesPerVisit, '内容继续浏览的信号', 2),
  ].join('')
  document.querySelector('#updated-at').textContent = `更新于 ${new Date(data.meta.updatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}${data.meta.stale ? '（上次成功快照）' : ''}`
  renderTrend(data)
  renderPanels(data)
  renderHealth(data)
}

async function loadDashboard() {
  const range = document.querySelector('#range').value
  const status = document.querySelector('#load-status')
  status.textContent = '正在更新数据…'
  try {
    const response = await fetch(RANGE_FILES[range], { cache: 'no-store' })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    renderDashboard(data)
    status.textContent = ''
  } catch {
    status.textContent = '暂时无法读取数据，请稍后刷新。'
    document.querySelector('#trend-chart').innerHTML = '<p class="empty-state">趋势数据暂不可用。</p>'
  }
}

if (typeof document !== 'undefined') {
  document.querySelector('#range').addEventListener('change', loadDashboard)
  loadDashboard()
}
