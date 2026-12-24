import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {
  createCatalog,
  names,
  sceneTypes,
  selectMatches,
  storeLink,
  updatePrices,
  marketURL,
} from '../dist/market.mjs'
import { similarity, describe } from '../dist/features.mjs'
import { analyze } from '../dist/segments.mjs'
import { manualPiece, personalRoom } from '../dist/photo.mjs'
import { ebayProvider, parseListings } from '../server/ebay.mjs'

const payload = JSON.parse(fs.readFileSync(new URL('../dist/catalog.json', import.meta.url)))
const example = payload.items[0]
function hit(p = example, amount = '149.95') {
  return {
    id: 'gid://shopify/ProductVariant/' + p.id,
    availableForSale: true,
    price: { amount, currencyCode: 'USD' },
    title: p.variant,
    product: { title: p.name, onlineStoreUrl: p.url },
  }
}
test('Every supported category has multiple products with a price, vector and safe URL', () => {
  assert.equal(new Set(payload.items.map((p) => p.id)).size, payload.items.length)
  const book = createCatalog(payload)
  for (const category of Object.keys(names)) {
    const rows = book.find(category)
    assert.ok(rows.length >= 2, category)
    for (const p of rows) {
      assert.equal(p.vector.length, 1000)
      assert.ok(p.price > 0)
      assert.ok(p.url.endsWith('?variant=' + p.id))
      assert.ok(!p.live)
    }
  }
  assert.ok(sceneTypes.flat().every((k) => names[k]))
})
test('A storefront reply cannot redirect shoppers to a different store', () => {
  assert.equal(storeLink(example.host, 'https://other.example/products/p', example.id), '')
  assert.equal(storeLink(example.host, 'javascript:alert(1)', example.id), '')
})
test('Variant IDs, stock and currency are validated before prices enter the estimate', () => {
  const valid = hit()
  for (const node of [
    null,
    { ...valid, id: 'other' },
    { ...valid, availableForSale: false },
    { ...valid, price: { amount: '20', currencyCode: 'EUR' } },
    hit(example, '0'),
    hit(example, 'NaN'),
  ]) {
    assert.ok(updatePrices([example], [node], Date.now())[0].sold)
  }
  const row = updatePrices([example], [valid], 123)[0]
  assert.deepEqual([row.live, row.price, row.checked], [true, 14995, 123])
  assert.throws(() => updatePrices([example], [], 123))
})
test('A refresh sends merchant variant IDs only, coalesces concurrent checks and caches the response', async () => {
  let count = 0
  const book = createCatalog({ items: [example] }, async (url, init) => {
    count++
    const data = JSON.parse(init.body)
    assert.deepEqual(data.variables, { ids: ['gid://shopify/ProductVariant/' + example.id] })
    assert.equal(init.credentials, 'omit')
    return Response.json({ data: { nodes: [hit()] } })
  })
  await Promise.all([book.refresh([example.kind]), book.refresh([example.kind])])
  await book.refresh([example.kind])
  assert.equal(count, 1)
  assert.equal(book.find(example.kind)[0].price, 14995)
})
test('Unavailable stores keep a dated fallback and never mark it live', async () => {
  const book = createCatalog({ items: [example] }, async () => {
    throw Error('offline')
  })
  await book.refresh([example.kind])
  assert.equal(book.find(example.kind)[0].live, false)
  assert.equal(book.find(example.kind)[0].price, example.price)
})
test('Choose visually similar products before sorting by unit price', () => {
  const f = { tone: [162, 115, 82] },
    rows = Array.from({ length: 8 }, (_, i) => ({
      tone: [162 + i * 5, 115, 82],
      kind: 'coffee',
      url: 'u' + i,
      id: i,
      price: [360, 200, 650, 500, 120, 320, 10, 1][i],
    }))
  assert.deepEqual(
    selectMatches(rows, 'coffee', f, 'price').map((p) => p.price),
    [120, 200, 320, 360, 500, 650],
  )
  assert.equal(selectMatches(rows, 'coffee', f)[0].id, 0)
  assert.equal(selectMatches(rows, 'sofa', f).length, 0)
  const vec = describe([1, 2, 3], new Uint8Array([160, 152, 136, 255]))
  assert.ok(similarity(vec, vec) > 0.999)
})
test('Scanned pieces are priced from the closest match, not the cheapest', () => {
  const feature = { tone: [162, 115, 82] }
  const rows = [
    { id: 'cheap', kind: 'coffee', url: 'a', tone: [150, 100, 70], price: 2399 },
    { id: 'close', kind: 'coffee', url: 'b', tone: [162, 115, 82], price: 24581 },
  ]
  const data = { find: (kind, f, sort) => selectMatches(rows, kind, f, sort) }
  const result = { plane: [], objects: [{ kind: 'coffee', feature, ax: 0.5, ay: 0.5, box: [0, 0, 1, 1] }] }
  const [item] = personalRoom({ width: 100, height: 100 }, result, data).items
  assert.equal(item.offer.id, 'close')
  assert.equal(item[1], 245.81)
})
test('A plain wall yields no tags. A sofa region produces a scaled contour with an internal anchor', () => {
  const n = 128 * 128,
    v = new Float32Array(n * 150)
  assert.deepEqual(analyze(v, 1280, 960).objects, [])
  for (let y = 50; y < 85; y++) for (let x = 31; x < 98; x++) v[23 * n + y * 128 + x] = 8
  const result = analyze(v, 1280, 960),
    p = result.objects[0]
  assert.equal(result.objects.length, 1)
  assert.equal(p.kind, 'sofa')
  assert.ok(p.ax > 0.24 && p.ax < 0.77 && p.ay > 0.39 && p.ay < 0.67)
  assert.match(p.path, /^M.*Z$/)
  const room = personalRoom({ width: 1280, height: 960 }, result, createCatalog(payload))
  assert.ok(room.items[0].offer.price > 0)
  assert.equal(room.wide.points.length, room.wide.silhouettes.length)
})
// Paint rectangles of ADE20K classes onto a wall and read back the tag names.
function scene(...boxes) {
  const n = 128 * 128,
    v = new Float32Array(n * 150)
  v.fill(8, 0, n)
  for (const [x0, y0, x1, y1, ...classes] of boxes)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) for (const k of classes) v[k * n + y * 128 + x] = 12
  return analyze(v, 1280, 960).objects.map((o) => o.kind)
}
const [FLOOR, BED, TABLE, SOFA, LAMP] = [3, 7, 15, 23, 36]
test('Lamps are named by what is under them', () => {
  const ground = [0, 100, 128, 128, FLOOR]
  assert.deepEqual(scene(ground, [60, 2, 72, 14, LAMP]), ['pendant'])
  assert.deepEqual(scene(ground, [60, 40, 72, 60, LAMP]), ['floor'])
  assert.ok(scene(ground, [60, 40, 72, 60, LAMP], [40, 62, 90, 90, TABLE]).includes('lamp'))
})
test('Small tables take their name from the furniture around them', () => {
  const table = [100, 80, 122, 104, TABLE]
  assert.ok(scene([10, 60, 90, 110, BED], table).includes('night'))
  assert.ok(scene([10, 60, 90, 100, SOFA], [30, 104, 80, 124, TABLE]).includes('coffee'))
  assert.deepEqual(scene([20, 60, 100, 100, TABLE]), ['table'])
})
test('A score split between seat classes still beats a rival', () => {
  const n = 128 * 128,
    v = new Float32Array(n * 150)
  v.fill(8, 0, n)
  for (let y = 50; y < 85; y++)
    for (let x = 31; x < 70; x++)
      for (const [k, score] of [[SOFA, 12.2], [19, 12], [30, 12], [31, 12]]) v[k * n + y * 128 + x] = score
  assert.deepEqual(analyze(v, 1280, 960).objects.map((o) => o.kind), ['chair'])
})
test('Manual tags near borders stay inside their image', () => {
  const item = manualPiece({ x: 0.99, y: 0.001 }, 'chair', { width: 1920, height: 700 })
  assert.ok(item.shape.box.every((n) => n >= 0 && n <= 1))
})
test('An excluded item changes the estimate exactly once and the other rooms stay independent', () => {
  const room = vm.runInNewContext(fs.readFileSync('dist/rooms.js', 'utf8') + ';({rooms,estimate,dollars})')
  assert.equal(room.estimate(0, 0), 6805)
  assert.equal(room.estimate(0, 4), 3565)
  room.rooms[0].items[2][1] = 419.99
  assert.equal(room.dollars(room.estimate(0, 0)), '$3,984.99')
  assert.equal(room.estimate(0, 4), 3565)
  assert.equal(room.estimate(2, 0), 4465)
})
test('Marketplace links use separate ascending price searches', () => {
  const q = new URL(marketURL('eBay', 'bed'))
  assert.equal(q.hostname, 'www.ebay.com')
  assert.equal(q.searchParams.get('_sop'), '15')
  assert.equal(new URL(marketURL('Amazon', 'chair')).searchParams.get('s'), 'price-asc-rank')
})
const listing = {
  itemId: '1',
  price: { value: '209', currency: 'USD' },
  title: 'Linen sofa',
  itemWebUrl: 'https://www.ebay.com/itm/121',
  buyingOptions: ['FIXED_PRICE'],
}
test('eBay results exclude auctions, slipcovers and foreign domains', () => {
  const rows = parseListings('sofa', [
    listing,
    { ...listing, title: 'Sofa slipcover' },
    { ...listing, buyingOptions: ['AUCTION'] },
    { ...listing, itemWebUrl: 'https://example.com/itm/666' },
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].price, 20900)
})
test('eBay is optional and reuses its token and results with a simulated Browse response', async () => {
  assert.equal(ebayProvider({}), null)
  const calls = []
  const search = ebayProvider(
    { EBAY_CLIENT_ID: 'fixture', EBAY_CLIENT_SECRET: 'fixture' },
    async (url, req) => {
      calls.push(String(url))
      return Response.json(
        req.method === 'POST' ? { access_token: 'fixture', expires_in: 7200 } : { itemSummaries: [listing] },
      )
    },
  )
  assert.equal((await search('sofa'))[0].name, 'Linen sofa')
  await search('sofa')
  await search('chair')
  assert.equal(calls.length, 3)
  assert.equal(new URL(calls[1]).searchParams.get('sort'), 'price')
})
