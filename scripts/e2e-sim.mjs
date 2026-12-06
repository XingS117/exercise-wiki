import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'

const PREVIEW_URL = 'http://127.0.0.1:4173'

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`Preview server did not start within ${timeoutMs}ms`)
}

const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173'], {
  shell: true,
  stdio: 'ignore',
})

try {
  await waitForServer(PREVIEW_URL)
  const browser = await chromium.launch({ channel: 'msedge' })

  for (const viewport of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 375, height: 812 },
  ]) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    const page = await context.newPage()
    await page.route('**/__analytics/pageview*', (route) => route.fulfill({ status: 204, body: '' }))
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    // 1. 首页加载与无横向溢出
    await page.goto(PREVIEW_URL, { waitUntil: 'networkidle' })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert.equal(overflow, false, `${viewport.name}: unexpected horizontal overflow on /`)

    // 2. 展开人体肌群图并点击胸肌区域筛选
    await page.getByRole('button', { name: '点人体部位筛选' }).click()
    await page.locator('.muscle-picker-bar__body svg').first().waitFor({ state: 'visible' })
    const chestPolygon = page.locator('.muscle-picker-bar__body svg [id="chest"], .muscle-picker-bar__body svg polygon').first()
    if (await chestPolygon.count()) {
      await chestPolygon.click({ force: true })
    }

    // 3. 进入指南页一键导入跟练计划
    await page.goto(`${PREVIEW_URL}/guides/beginner-chest-workout`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: /一键导入跟练计划/ }).click()
    await page.locator('.training-list__panel').waitFor({ state: 'visible' })

    // 4. 点击开始本次训练并打卡一组触发组间休息倒计时
    await page.getByRole('button', { name: /开始本次训练/ }).click()
    await page.locator('.workout-status-bar.is-running').waitFor({ state: 'visible' })
    await page.locator('.set-check').first().click()
    await page.locator('.rest-banner').waitFor({ state: 'visible' })

    // 5. 测试防误退出确认（训练进行中点关闭按钮）
    await page.getByRole('button', { name: '关闭跟练面板' }).click()
    await page.locator('.exit-guard-banner').waitFor({ state: 'visible' })
    await page.getByRole('button', { name: '确认收起' }).click()
    await page.locator('.training-list__panel').waitFor({ state: 'hidden' })

    // 6. 打开跟练面板查看配重与 1RM 工具
    await page.getByRole('button', { name: '开始跟练' }).click()
    await page.getByRole('tab', { name: '配重与1RM' }).click()
    await page.locator('.plate-visual__chips').waitFor({ state: 'visible' })
    await page.getByRole('button', { name: '关闭跟练面板' }).click()
    if (await page.locator('.exit-guard-banner').isVisible()) {
      await page.getByRole('button', { name: '确认收起' }).click()
    }

    // 7. 打开小文教练验证 GLM-4.6 免费标记 + 一键配课
    await page.getByRole('button', { name: '打开小文教练' }).click()
    await page.locator('.xiaowen-panel').waitFor({ state: 'visible' })
    const coachText = await page.locator('.xiaowen-head').innerText()
    assert.ok(coachText.includes('GLM-4.6'), `${viewport.name}: missing GLM-4.6 badge`)
    await page.getByRole('button', { name: '一键配课' }).click()
    await page.locator('.xiaowen-plan-card').first().waitFor({ state: 'visible' })
    await page.getByRole('button', { name: '关闭小文教练' }).click()

    // 8. 详情页肌群图解检查
    await page.goto(`${PREVIEW_URL}/exercise/0025`, { waitUntil: 'networkidle' })
    await page.locator('.detail-muscle-map svg').first().waitFor({ state: 'visible' })

    assert.deepEqual(errors, [], `${viewport.name}: console/page errors: ${errors.join('; ')}`)
    console.log(`✔ E2E simulation passed on ${viewport.name} (${viewport.width}x${viewport.height})`)
    await context.close()
  }

  await browser.close()
} finally {
  server.kill()
}
