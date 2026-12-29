// Run with optional external Playwright installation and CHROMIUM_PATH.
// Real local Inlay UI; deterministic mocked public storefront stock, not live prices.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createApp } from '../server/local.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const { items } = JSON.parse(await readFile(new URL('../dist/catalog.json', import.meta.url)))
const index = new Map(items.map(p => [p.host + '/' + p.id, p]))
const server = createApp({})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const url = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.addInitScript(() => {
    const real = Date.now.bind(Date)
    window.stockBrowserOffset = 0
    Date.now = () => real() + window.stockBrowserOffset
  })
  let unavailable = null
  await page.route('**/*', async route => {
    const request = route.request(), u = new URL(request.url())
    if (u.origin === url) return route.continue()
    if (u.pathname.endsWith('/graphql.json') && request.method() === 'POST') {
      const { ids } = request.postDataJSON().variables
      const nodes = ids.map(id => {
        const key = u.hostname + '/' + id.split('/').pop(), p = index.get(key)
        assert.ok(p, key)
        return { id, title: p.variant || 'Default Title', availableForSale: key !== unavailable,
          price: { amount: String(p.price / 100), currencyCode: 'USD' },
          product: { title: p.name, onlineStoreUrl: p.url } }
      })
      return route.fulfill({ json: { data: { nodes } } })
    }
    return route.abort()
  })
  await page.goto(url)
  await page.locator('[data-id="prices"]').click()
  const tag = page.locator('[data-id="tag2"]')
  const open = async () => {
    await tag.click()
    await page.locator('#inspection[open]').waitFor()
    await page.waitForFunction(() => document.querySelector('.offer:not([disabled])'))
  }
  const close = async () => {
    await page.locator('#inspection .x').click()
    await page.waitForFunction(() => !document.querySelector('#buttons').inert)
  }
  await open()
  const first = page.locator('.product').first()
  const choice = new URL(await first.locator('a').getAttribute('href'))
  const key = choice.hostname + '/' + choice.searchParams.get('variant')
  await first.locator('.offer').click()
  await page.waitForFunction(() => !document.querySelector('#buttons').inert)
  await open()
  await page.locator('#sort').selectOption('price')
  await page.waitForFunction(() => document.querySelector('.offer:not([disabled])'))
  await page.locator('#lock').click()
  assert.equal(await page.locator('#lock').getAttribute('aria-pressed'), 'true')
  await close()
  unavailable = key
  await page.evaluate(() => { window.stockBrowserOffset = 6 * 60 * 1000 })
  await open()
  console.log('sold selection:', await page.locator('#piece-info').textContent(), 'lock:', await page.locator('#lock').getAttribute('aria-pressed'))
  assert.match(await page.locator('#piece-info').textContent(), /Selection unavailable/)
  assert.equal(await page.locator('#chosen-price').textContent(), 'Check')
  assert.equal(await page.locator('#lock').getAttribute('aria-pressed'), 'true', 'known unavailable selected item must retain its lock')
  assert.equal(await page.locator('#lock').isVisible(), true)
  await close()
  await page.locator('#budget').click()
  await page.locator('#planner[open]').waitFor()
  await page.waitForFunction(() => /Locked but unavailable/.test(document.querySelector('#plan-status').textContent))
  assert.equal(await page.locator('#apply-plan').isDisabled(), true)
  await page.locator('#planner .x').click()
  await page.locator('#shopping').click()
  await page.waitForFunction(() => /checked just now/.test(document.querySelector('#list-state').textContent))
  assert.match(await page.locator('.list-row.gone').innerText(), /Unavailable at the store/)
  assert.equal(await page.locator('#list-total').textContent(), '—')
  await page.locator('#list .x').click()
  unavailable = null
  await page.evaluate(() => { window.stockBrowserOffset = 12 * 60 * 1000 })
  await open()
  assert.equal(await page.locator('#lock').getAttribute('aria-pressed'), 'true')
  assert.match(await page.locator('#piece-info').textContent(), /Store price/)
  assert.notEqual(await page.locator('#chosen-price').textContent(), 'Check')
  await close()
  await page.locator('#budget').click()
  await page.locator('#limit').fill('999999')
  await page.waitForFunction(() => !document.querySelector('#apply-plan').disabled)
  await page.locator('#apply-plan').click()
  await page.locator('#shopping').click()
  await page.waitForFunction(() => /checked just now/.test(document.querySelector('#list-state').textContent))
  assert.equal(await page.locator('.list-row.gone').count(), 0)
  assert.equal(await page.locator('.list-row').count(), 6)
  assert.deepEqual(errors, [])
  console.log('PASS real bundled room: search, sort, select, lock, sold exclusion, planner guard, list and restored stock')
} finally {
  await browser?.close()
  server.close()
}
