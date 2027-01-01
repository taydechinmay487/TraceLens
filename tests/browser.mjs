import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const app = process.env.APP_URL || 'http://127.0.0.1:5173/'
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  headless: true,
})
try {
  await mkdir('.preview', { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, timezoneId: 'UTC' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await page.goto(app)
  await page.getByText('Propagation map', { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  const capture = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    await page.screenshot({ path: '.preview/home-' + width + '.png', fullPage: width < 600 })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width, 'overflow at ' + width)
  }
  await capture(1440, 940)
  await capture(1280, 800)
  await capture(390, 820)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const close = () => button('Close').click()
  await button('Filter map').click()
  await page.getByRole('checkbox', { name: /Telegram/ }).uncheck()
  await button('Done').click()
  assert.equal(await page.locator('g[aria-label$=" on Telegram"]').count(), 0)
  await button('Telegram').click()
  await button('Expand map').click()
  await button('Zoom in').click()
  await button('Reset view').click()
  await button('Exit fullscreen').click()
  await button('Play timeline').click()
  await page.waitForTimeout(350)
  await button('Pause playback').click()
  assert.ok((await page.locator('.node').count()) < 40)
  await page.getByRole('slider').press('End')
  assert.ok((await page.locator('.node').count()) > 300)
  await page.setViewportSize({ width: 1366, height: 900 })
  await button('Inspect @skylinewatch on X').click()
  await page.getByText('Earlier evidence').waitFor()
  await close()
  await button('Coordinated amplification').click()
  assert.equal(await page.locator('dialog .result').count(), 8)
  await page.locator('dialog .result').first().click()
  await button('Back').click()
  await close()
  await button('Save investigation').click()
  await page.locator('tbody').getByRole('button', { name: 'Save source' }).first().click()
  await button('Saved').click()
  assert.equal(await page.locator('.case-row').count(), 1)
  assert.equal(await page.locator('tbody tr').count(), 1)
  await button('Investigations').click()
  await button('New investigation').click()
  await button('Import JSON').click()
  const sources = [
    {
      author: 'City Desk',
      platform: 'News',
      type: 'Article',
      text: 'Town square will reopen in the summer.',
      time: '2024-08-16T01:30:00Z',
      url: 'https://example.org/1',
    },
    {
      author: '@reader',
      platform: 'X',
      type: 'Post',
      text: 'The summer reopening is confirmed.',
      time: '2024-08-16T04:30:00Z',
      url: 'https://example.org/2',
      cites: 'https://example.org/1',
    },
  ]
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'input.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ claim: 'Town square reopens this summer', sources })),
  })
  await page.getByText(/2 records loaded/).waitFor()
  await button('Create investigation').click()
  await page.getByRole('heading', { name: 'Town square reopens this summer' }).waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Town square reopens this summer' }).waitFor()
  await page.screenshot({ path: '.preview/imported.png' })
  await button('Add sources').click()
  await button('Manual entry').click()
  await page.getByLabel('Format', { exact: true }).selectOption('Image')
  await page.getByLabel('Source name').fill('@photos')
  await page.getByLabel('Post, caption or article excerpt').fill('Latest photo from the town square.')
  await page.locator('dialog input[type=file]').setInputFiles('public/aurora.png')
  await page.locator('dialog .attachment').waitFor()
  await page.locator('dialog').getByRole('button', { name: 'Add sources', exact: true }).click()
  await page.getByText('3 sources', { exact: true }).waitFor()
  await button('Export').click()
  const download = page.waitForEvent('download')
  await page.getByText('Analysis report').click()
  const file = await download
  const report = JSON.parse(await (await import('node:fs/promises')).readFile(await file.path(), 'utf8'))
  assert.equal(report.sources.length, 3)
  assert.equal(report.connections[0].kind, 'Citation')
  assert.equal(report.sources[2].frames.length, 1)
  await button('Add sources').click()
  await button('Manual entry').click()
  await page.getByLabel('Format', { exact: true }).selectOption('Video')
  await page.getByLabel('Source name').fill('City clips')
  await page.getByLabel('Post, caption or article excerpt').fill('New clip from the town square.')
  await page.locator('dialog input[type=file]').setInputFiles('tests/sample.webm')
  await page.locator('dialog .attachment, dialog .error').waitFor({ timeout: 16000 })
  if (await page.locator('dialog .error').count())
    throw new Error(await page.locator('dialog .error').innerText())
  await page.locator('dialog').getByRole('button', { name: 'Add sources', exact: true }).click()
  await page.getByText('4 sources', { exact: true }).waitFor()
  await button('City clips').click()
  await page.getByText(/3 visual fingerprint/).waitFor()
  await close()
  await button('Investigation options').click()
  await button('Delete investigation').click()
  await button('Delete').click()
  await button('Inspect @skylinewatch on X').waitFor()
  const timerPage = await browser.newPage()
  timerPage.setDefaultTimeout(7000)
  await timerPage.clock.install()
  let checks = 0
  await timerPage.route('**/api/trace', async (route) => {
    const coverage = [
      { channel: 'Google News', method: 'Feed', state: 'ok', count: 1, detail: 'Test feed' },
    ]
    if (route.request().method() === 'GET') return route.fulfill({ json: coverage })
    checks++
    const hits = sources
      .slice(0, Math.min(2, checks))
      .map((row) => ({ ...row, via: 'Google News', time: Date.parse(row.time) }))
    return route.fulfill({
      json: {
        hits,
        trace: {
          keywords: 'town square',
          input: 'town square',
          coverage,
          checked: await timerPage.evaluate(() => Date.now()),
          skipped: 0,
        },
      },
    })
  })
  await timerPage.goto(app)
  await timerPage.getByLabel('Claim or public link').fill('town square')
  await timerPage.getByRole('button', { name: 'Trace claim' }).click()
  await timerPage.getByText('1 source', { exact: true }).waitFor()
  await timerPage.clock.fastForward(121000)
  await timerPage.getByText('2 sources', { exact: true }).waitFor()
  assert.equal(checks, 2)
  await timerPage.getByLabel('Automatic refresh').selectOption('0')
  await timerPage.reload()
  await timerPage.getByText('2 sources', { exact: true }).waitFor()
  await timerPage.clock.fastForward(121000)
  assert.equal(checks, 2)
  await timerPage.close()
  if (process.env.LIVE_TEST) {
    await button('New investigation').click()
    await button('Search online').click()
    await page.getByLabel('Claim or topic').fill('Northern lights')
    await button('Search sources').click()
    await page.locator('.hit').first().waitFor({ timeout: 15000 })
    console.log('Public feed results:', await page.locator('.hit').count())
    await page.locator('.hit input').first().check()
    await page
      .locator('dialog')
      .getByRole('button', { name: /Create investigation/ })
      .click()
    await page.getByText('1 source', { exact: true }).waitFor()
    await page.getByLabel('Claim or public link').fill('NASA Artemis III')
    await button('Trace claim').click()
    await button('Refresh').waitFor({ timeout: 25000 })
    await page.waitForTimeout(400)
    await page.screenshot({ path: '.preview/live.png' })
    await page.getByLabel('Automatic refresh').selectOption('0')
    await page.locator('.coverage-link').click()
    await page.screenshot({ path: '.preview/coverage.png' })
    await close()
    await button('Refresh').click()
    await page.getByText(/No new matches|\d+ added/).waitFor({ timeout: 18000 })
    await page.setViewportSize({ width: 390, height: 850 })
    await page.waitForTimeout(300)
    await page.screenshot({ path: '.preview/live-mobile.png' })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
    await button('New investigation').click()
    await page
      .locator('dialog input[name="trace"]')
      .fill('https://x.com/Interior/status/463440424141459456')
    await page.locator('dialog').getByRole('button', { name: 'Trace claim' }).click()
    await page.getByRole('heading', { name: /Sunsets don/ }).waitFor({ timeout: 25000 })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
