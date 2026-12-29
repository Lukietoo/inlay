import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { maxTags } from '../dist/limits.mjs'
import { framing, positionTags } from '../dist/scan-model.mjs'
import { listRows, checkRow, listTotal, sharedList, offerKey, encodeList, decodeList, refreshRoomPrices } from '../dist/shopping.mjs'

const read = (name) => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8')
const { frame, getTags } = runInNewContext(read('scene.js') + ';({frame,getTags})', {
  dollars: (n) => '$' + n,
})
const ctx = { measureText: (txt) => ({ width: txt.length * 7.8 }) }
// The same rooms on every run: half scattered, half with every piece in one spot.
function anchors(seed, count) {
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const spread = seed % 2 ? 1 : 0.1
  return Array.from({ length: count }, () => [
    0.5 + (random() - 0.5) * spread,
    0.5 + (random() - 0.5) * spread,
  ])
}

for (const [w, h] of [
  [800, 600],
  [1024, 768],
  [1280, 720],
  [1363, 936],
  [1920, 1080],
])
  for (const budget of [false, true]) {
    const name = 'a full room of desktop tags stays separate at ' + w + 'x' + h
    test(name + (budget ? ' above the budget' : ''), () => {
      for (const [iw, ih] of [
        [1600, 900],
        [900, 1600],
      ])
        for (let seed = 1; seed <= 40; seed++) {
          const f = frame(w, h, iw, ih, 0, 0, true)
          const spots = anchors(seed, maxTags)
          const room = { items: spots.map(() => ['Pendant light', 1234.99]) }
          const g = {
            points: spots.map(([x, y]) => [
              x * iw,
              y * ih,
              Math.min(0.89, Math.max(0.11, x + 0.1)),
              Math.max(0.05, y - 0.2),
            ]),
          }
          const s = budget
            ? { preview: spots.map(() => ({ price: 123499, tile: 1 })), atlas: {}, panelTop: h - 200 }
            : {}
          const tags = getTags(ctx, f, room, g, s)
          assert.equal(tags.length, maxTags)
          for (const [i, b] of tags.entries()) {
            assert.ok(b.tx - b.w / 2 >= 0 && b.tx + b.w / 2 <= w)
            if (budget) assert.ok(b.ty + b.h / 2 <= h - 200)
            for (const a of tags.slice(0, i))
              assert.ok(Math.abs(a.ty - b.ty) >= b.h - 0.02 || Math.abs(a.tx - b.tx) >= (a.w + b.w) / 2 - 0.02)
          }
        }
    })
  }

// Top and bottom are the space between the live camera controls, measured in a browser.
for (const [width, height, top, bottom] of [
  [320, 568, 68, 390],
  [390, 844, 68, 683],
  [568, 320, 62, 234],
  [667, 375, 62, 289],
  [844, 390, 62, 304],
  [1363, 936, 72, 773],
])
  test('the live camera shows every tag at ' + width + 'x' + height, () => {
    for (let seed = 1; seed <= 40; seed++) {
      const objects = anchors(seed, maxTags).map(([ax, ay]) => ({ ax, ay }))
      const boxes = positionTags(objects, framing(1280, 720, width, height), { width, top, bottom })
      assert.deepEqual(boxes.map((b) => b.index).sort((a, b) => a - b), [...objects.keys()])
      for (const [i, b] of boxes.entries()) {
        assert.ok(b.left >= 0 && b.left + b.w <= width && b.top >= top && b.top + b.h <= bottom + 0.01)
        for (const a of boxes.slice(0, i))
          assert.ok(Math.abs(a.left - b.left) >= b.w || Math.abs(a.top - b.top) >= b.h)
      }
    }
  })

const sofa = {
  kind: 'sofa',
  host: 'www.albanypark.com',
  shop: 'Albany Park',
  id: '42681638846515',
  price: 203700,
  name: 'Lido Sofa',
  variant: 'Chalk',
  tile: 3,
  url: 'https://www.albanypark.com/products/lido-sofa?variant=42681638846515',
}
const lamp = {
  kind: 'floor',
  host: 'www.umbra.com',
  shop: 'Umbra',
  id: '555',
  price: 14999,
  name: 'Lamp',
  tile: 4,
  url: 'https://www.umbra.com/products/caf%C3%A9_lamp?variant=555',
  live: true,
  checked: Date.UTC(2026, 11, 24, 4, 45),
}
const piece = (offer) => Object.assign([offer?.name, offer ? offer.price / 100 : null], { kind: offer?.kind, offer })
const stocked = (...offers) => ({
  date: '2026-12-22',
  current: (o) => offers.find((p) => p.host === o.host && p.id === o.id) ?? o,
})

test('the list groups identical products and skips excluded or unpriced pieces', () => {
  const items = [piece(sofa), piece(lamp), piece({ ...sofa }), piece(), piece(sofa)]
  const { rows, unpriced } = listRows(items, 1 << 4, '2026-12-22')
  assert.equal(unpriced, 1)
  assert.deepEqual(
    rows.map((r) => [r.kind, r.quantity]),
    [
      ['sofa', 2],
      ['floor', 1],
    ],
  )
  assert.equal(rows[0].time, Date.UTC(2026, 11, 22, 12))
  assert.equal(rows[1].time, lamp.checked)
  assert.deepEqual(listTotal(rows), { cents: 2 * 203700 + 14999, pieces: 3, gone: 0 })
})

test('room and shopping list exclude a known unavailable choice but retain its lock and restore its price on recovery', () => {
  const sofaItem = piece(sofa)
  sofaItem.locked = true
  const items = [sofaItem, piece(lamp)]
  const gone = { ...sofa, sold: true, live: false }
  assert.equal(refreshRoomPrices(items, stocked(gone, lamp)), true)
  assert.equal(sofaItem[1], null)
  assert.equal(sofaItem.offer.sold, true)
  assert.equal(sofaItem.locked, true)
  // No one-frame stale total when the list is reopened and checks are pending.
  const { rows } = listRows(items, 0, '2026-12-22')
  assert.equal(rows[0].status, 'gone')
  assert.equal(listTotal(rows).cents, lamp.price)
  assert.equal(items.reduce((sum, item) => sum + (item[1] || 0), 0) * 100, lamp.price)
  assert.equal(refreshRoomPrices(items, stocked(gone, lamp)), false)

  const back = { ...sofa, sold: false, live: true, price: 180000, checked: Date.now() }
  assert.equal(refreshRoomPrices(items, stocked(back, lamp)), true)
  assert.equal(sofaItem[1], 1800)
  assert.equal(sofaItem.offer.checked, back.checked)
  assert.equal(sofaItem.locked, true)
  assert.equal(listTotal(listRows(items, 0, '2026-12-22').rows).cents, back.price + lamp.price)
})

test('chosen quantities are kept between 1 and 99', () => {
  const quantity = (extra) =>
    listRows([piece(sofa)], 0, '2026-12-22', new Map([[offerKey(sofa), extra]])).rows[0].quantity
  assert.deepEqual([3, -5, 500].map(quantity), [4, 1, 99])
})

test('a shared link restores products, quantities, prices and dates without the catalog', () => {
  const { rows } = listRows([piece(sofa), piece(lamp)], 0, '2026-12-22', new Map([[offerKey(lamp), 3]]))
  const code = encodeList(rows)
  assert.match(code, /^[\w.~%-]+$/)
  const back = decodeList(new URL('https://example.org/#list=' + code).hash.slice(6))
  assert.equal(back.missing, 0)
  for (const [i, r] of back.rows.entries()) {
    for (const key of ['key', 'kind', 'price', 'quantity', 'time']) assert.equal(r[key], rows[i][key])
    assert.equal(r.offer.url, rows[i].offer.url)
  }
  assert.equal(back.rows[1].offer.name, 'Café lamp')
  assert.deepEqual(listTotal(back.rows), listTotal(rows))
  assert.deepEqual(decodeList(code.replaceAll('~', '%7E').replaceAll('_', '%5F')).rows, back.rows)
})

test('a full list stays short enough to send', () => {
  const { items } = JSON.parse(read('catalog.json'))
  const longest = items.sort((a, b) => b.url.length - a.url.length).slice(0, maxTags)
  const { rows } = listRows(longest.map(piece), 0, '2026-12-22')
  assert.equal(rows.length, maxTags)
  assert.ok(encodeList(rows).length < 2000)
  assert.equal(decodeList(encodeList(rows)).rows.length, maxTags)
})

test('damaged links and unknown stores are rejected, and good rows survive', () => {
  const { rows } = listRows([piece(sofa), piece(lamp)], 0, '2026-12-22')
  const code = encodeList(rows)
  for (const bad of ['', '1', '2~' + code.slice(2), code.slice(0, 20), 'hello'])
    assert.equal(decodeList(bad), null, bad)
  const evil = [
    'sofa_evil.example_1_2s_1_abc_x',
    'constructor_www.umbra.com_1_2s_1_abc_x',
    'sofa_www.umbra.com_1_-5_1_abc_x',
    'sofa_www.umbra.com_1_2s_0_abc_x',
    'sofa_www.umbra.com_1_2s_1_abc_../../cart',
    'sofa_www.umbra.com@evil.example_1_2s_1_abc_x',
  ]
  const mixed = decodeList([code, ...evil].join('~'))
  assert.equal(mixed.rows.length, 2)
  assert.equal(mixed.missing, evil.length)
})

test('marketplace listings stay in the list but out of the link', () => {
  const ebay = { id: 'ebay-1', shop: 'eBay', marketplace: true, live: true, price: 5000, url: 'https://www.ebay.com/itm/1' }
  const { rows } = listRows([piece(ebay), piece(sofa)], 0, '2026-12-22')
  assert.equal(rows[0].time, null)
  assert.equal(checkRow(rows[0], stocked()).status, 'unknown')
  assert.equal(decodeList(encodeList(rows)).rows.length, 1)
})

test('rechecking shows price changes, sold products and the newest price when a store is down', () => {
  const { rows } = listRows([piece(sofa)], 0, '2026-12-22')
  const [row] = rows
  const later = row.time + 86400000
  const live = checkRow(row, stocked({ ...sofa, price: 180000, live: true, checked: later }))
  assert.deepEqual([live.status, live.price, live.was, live.time], ['live', 180000, 203700, later])
  const same = checkRow(row, stocked({ ...sofa, live: true, checked: later }))
  assert.equal(same.was, undefined)
  const gone = checkRow(row, stocked({ ...sofa, sold: true }))
  assert.equal(gone.status, 'gone')
  assert.deepEqual(listTotal([gone, live]), { cents: 180000, pieces: 1, gone: 1 })
  const newer = checkRow({ ...row, price: 150000, time: later }, stocked({ ...sofa, live: false }))
  assert.deepEqual([newer.status, newer.price, newer.time, newer.was], ['saved', 150000, later, undefined])
  const dropped = checkRow({ ...row, offer: { ...sofa, tile: undefined } }, stocked())
  assert.deepEqual([dropped.status, dropped.price], ['unknown', row.price])
})

test('the native share message totals only items the recipient can open', () => {
  const ebay = { id: 'ebay-1', shop: 'eBay', marketplace: true, price: 5000, url: 'https://www.ebay.com/itm/1' }
  const { rows } = listRows([piece(ebay), piece(lamp), piece(lamp)], 0, '2026-12-22')
  const { code, cents, pieces } = sharedList(rows)
  assert.deepEqual([pieces, cents], [2, lamp.price * 2])
  assert.deepEqual(listTotal(decodeList(code).rows), { pieces, cents, gone: 0 })
  assert.equal(listTotal(rows).pieces, 3)
})

test('unavailable products survive sharing without inflating offline totals', () => {
  const gone = { ...sofa, live: false, sold: true }
  const { rows } = listRows([piece(gone), piece(gone), piece(lamp)], 0, '2026-12-22')
  const { code, cents, pieces } = sharedList(rows)
  assert.deepEqual([pieces, cents], [1, lamp.price])
  const back = decodeList(code)
  assert.equal(back.missing, 0)
  assert.deepEqual(listTotal(back.rows), listTotal(rows))
  const [sold] = back.rows
  assert.equal(sold.quantity, 2)
  for (const catalog of [stocked(), stocked(sofa), stocked(gone)]) {
    assert.equal(checkRow(sold, catalog).status, 'gone')
  }
  const restored = checkRow(sold, stocked({ ...sofa, live: true, checked: Date.now() }))
  assert.equal(restored.status, 'live')
  assert.equal(listTotal([restored]).cents, sofa.price * 2)
})
