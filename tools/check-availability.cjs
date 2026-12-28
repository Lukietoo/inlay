// Optional end-to-end check (requires Playwright in the test environment).
// Start node server/local.mjs, then run node tools/check-availability.cjs.
// The local ONNX workers genuinely scan the bundled image; storefront replies
// are simulated and all external HTTPS traffic is blocked.
const { chromium } = require(process.env.INLAY_PLAYWRIGHT_MODULE || 'playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
const data = JSON.parse(fs.readFileSync(root + '/dist/catalog.json', 'utf8'))
const lookup = new Map(data.items.map((p) => [p.host + '/' + p.id, p]))
const cents = (s) => Math.round(Number(s.replace(/[^0-9.]/g, '')) * 100)
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.INLAY_CHROMIUM || undefined,
    headless: true,
    args: JSON.parse(process.env.INLAY_CHROMIUM_ARGS || '[]'),
  })
  try {
    const page = await b.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'reduce' })
    const errors = []
    const modelResponses = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.url().endsWith('.onnx')) modelResponses.push([r.url().split('/').at(-1), r.status()])
    })
    await page.addInitScript(() => {
      const now = Date.now
      window.__timeShift = 0
      Date.now = () => now() + window.__timeShift
    })
    let target = null,
      mockReplies = 0,
      sold = true
    await page.route('https://**/*', async (route) => {
      const req = route.request(),
        host = new URL(req.url()).host
      if (!target || host !== target.host || !req.url().includes('/graphql.json')) return route.abort()
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type',
        'access-control-allow-methods': 'POST,OPTIONS',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      const ids = req.postDataJSON().variables.ids
      const nodes = ids.map((gid) => {
        const id = gid.split('/').at(-1),
          p = lookup.get(host + '/' + id)
        if ((id === target.id && sold) || !p) return null
        return {
          id: gid,
          title: p.variant || 'Default Title',
          availableForSale: true,
          price: {
            amount: ((p.price + (id === target.id && !sold ? 1000 : 0)) / 100).toFixed(2),
            currencyCode: 'USD',
          },
          product: { title: p.name, onlineStoreUrl: p.url },
        }
      })
      mockReplies++
      return route.fulfill({
        status: 200,
        headers,
        contentType: 'application/json',
        body: JSON.stringify({ data: { nodes } }),
      })
    })
    await page.goto(process.env.INLAY_URL || 'http://127.0.0.1:8000')
    await page.locator('#imports').waitFor({ state: 'visible', timeout: 30000 })
    await page.locator('#imports').click()
    await page.locator('#fileInput').setInputFiles(root + '/dist/rooms/loft.png')
    await page.waitForFunction(
      () =>
        document.querySelector('#heading').textContent.includes('Your room') &&
        !document.querySelector('#picker').open,
      {},
      { timeout: 120000 },
    )
    const tags = page.locator('#buttons button[data-id^=tag]')
    await tags.first().waitFor({ state: 'visible', timeout: 15000 })
    const before = await tags.count()
    console.log('actual photo model responses', modelResponses, 'tags', before)
    assert(before >= 2)
    assert(modelResponses.some(([name, status]) => name === 'seg.onnx' && status === 200))
    assert(modelResponses.some(([name, status]) => name === 'mobile.onnx' && status === 200))
    await tags.first().click()
    await page.locator('#products .offer').first().waitFor({ timeout: 30000 })
    const priorKind = await page.locator('#detail-title').innerText()
    await page.locator('#correct').click()
    const kind = await page.locator('#kind').inputValue()
    const replacement = kind === 'chair' ? 'coffee' : 'chair'
    await page.locator('#kind').selectOption(replacement)
    await page.locator('#saveKind').click()
    const expected = replacement === 'chair' ? 'Accent chair' : 'Coffee table'
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#inspection').open &&
        document.querySelector('#detail-title').textContent === expected,
      expected,
      { timeout: 30000 },
    )
    await page.locator('#products .offer').first().waitFor({ timeout: 30000 })
    assert.equal(await tags.count(), before)
    console.log('corrected', priorKind, 'to', expected)
    await page.getByRole('button', { name: 'Close details' }).click()
    await page.locator('#budget').click()
    await page.waitForFunction(
      () =>
        !document.querySelector('#plan-status').textContent.includes('Matching') &&
        !document.querySelector('#plan-note').textContent.includes('Checking'),
      {},
      { timeout: 30000 },
    )
    let budget = 150000
    await page.locator('#limit').fill('1500')
    await page.waitForTimeout(200)
    if (await page.locator('#apply-plan').isDisabled()) {
      budget = 500000
      await page.locator('#limit').fill('5000')
    }
    await page.locator('#apply-plan').waitFor({ state: 'visible' })
    assert.equal(await page.locator('#apply-plan').isEnabled(), true)
    const planned = cents(await page.locator('#plan-total').textContent())
    assert(planned <= budget)
    await page.locator('#apply-plan').click()
    await page.locator('#shopping').click()
    await page.waitForFunction(
      () => document.querySelector('#list-state').textContent.includes('saved prices'),
      {},
      { timeout: 15000 },
    )
    const originalTotal = cents(await page.locator('#list-total').textContent())
    assert.equal(originalTotal, planned)
    const row = page.locator('#list-items .list-row').first()
    const u = new URL(await row.locator('a').getAttribute('href'))
    const targetAmount = cents(await row.locator('.list-side strong').textContent())
    target = {
      host: data.items.find(
        (p) =>
          p.id === u.searchParams.get('variant') &&
          p.host.replace(/^www\./, '') === u.host.replace(/^www\./, ''),
      ).host,
      id: u.searchParams.get('variant'),
    }
    const roomBefore = await page.locator('#updates').textContent()
    console.log('pre-sold room', roomBefore, 'list', originalTotal, 'target', target, targetAmount)
    await page.getByRole('button', { name: 'Close shopping list' }).click()
    await page.evaluate(() => (window.__timeShift = 600000))
    await page.locator('#shopping').click()
    await page.locator('#list-items .list-row.gone').first().waitFor({ timeout: 20000 })
    assert(mockReplies > 0)
    const afterList = cents(await page.locator('#list-total').textContent())
    assert.equal(afterList, originalTotal - targetAmount)
    console.log('post-sold list', afterList, await page.locator('#list-note').textContent())
    await page.getByRole('button', { name: 'Close shopping list' }).click()
    const roomAfter = await page.locator('#updates').textContent()
    console.log('post-sold room', roomAfter, 'expected cents', afterList)
    if (process.env.INLAY_SCREENSHOT) await page.screenshot({ path: process.env.INLAY_SCREENSHOT })
    assert.equal(
      cents(roomAfter.match(/Estimated total (\$[\d,.]+) USD/)[1]),
      afterList,
      'Room should not count sold-out product that the shopping list excludes',
    )
    // Reopen while known sold: the saved stale price must not flash back into the list.
    await page.locator('#shopping').click()
    await page.locator('#list-items .list-row.gone').first().waitFor()
    assert.equal(cents(await page.locator('#list-total').textContent()), afterList)
    await page.getByRole('button', { name: 'Close shopping list' }).click()
    sold = false
    await page.evaluate(() => (window.__timeShift += 600000))
    await page.locator('#shopping').click()
    await page.waitForFunction(
      () =>
        !document.querySelector('#list-items .list-row.gone') &&
        document.querySelector('#list-state').textContent.includes('checked just now'),
      {},
      { timeout: 20000 },
    )
    const returned = cents(await page.locator('#list-total').textContent())
    assert.equal(returned, originalTotal + 1000)
    await page.getByRole('button', { name: 'Close shopping list' }).click()
    const restored = await page.locator('#updates').textContent()
    assert.equal(cents(restored.match(/Estimated total (\$[\d,.]+) USD/)[1]), returned)
    console.log('restocked price updated by $10; room/list', restored, returned)
    assert.deepEqual(errors, [])
    console.log('PASS actual bundled model scan, corrected tag, budget and stock-aware room/list agreement')
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
