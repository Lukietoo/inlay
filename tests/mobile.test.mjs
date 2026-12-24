import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { useScanner, resultSummary } from '../dist/mobile.mjs'
import { maxTags } from '../dist/limits.mjs'

const read = (name) => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8')
test('phone orientations and the standalone link start in the scanner, desktop keeps the studio', () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
    [844, 390],
    [932, 430],
  ]) {
    assert.equal(useScanner({ width, height }), true)
  }
  assert.equal(useScanner({ width: 1024, height: 768, touch: true }), true)
  const desk = { width: 1363, height: 936 }
  assert.equal(useScanner(desk), false)
  assert.equal(useScanner({ ...desk, search: '?scan=0' }), false)
  const app = JSON.parse(read('manifest.json'))
  assert.equal(app.display, 'standalone')
  assert.ok(useScanner({ ...desk, search: new URL(app.start_url, 'https://example.org/').search }))
  for (const icon of app.icons) assert.ok(read(icon.src).length > 0)
})

test('scans total included prices in cents and never count missing prices as free', () => {
  const items = [
    ['Desk', 90.41],
    ['Lamp', 34.8],
    ['Art', null],
  ]
  assert.deepEqual(resultSummary(items, 0), { price: 125.21, count: '3 pieces', label: '2 included' })
  assert.equal(resultSummary(items, 2).price, 90.41)
  assert.equal(resultSummary(items, 3).price, null)
  assert.equal(resultSummary([], 0).count, 'No tags yet')
  assert.equal(resultSummary([items[0]], 0).label, 'Est. · Saved prices')
  items[0].offer = { live: true }
  assert.equal(resultSummary([items[0]], 0).label, 'Estimated total')
})

const { frame, getTags } = runInNewContext(read('scene.js') + ';({frame,getTags})', {
  dollars: (n) => '$' + n,
})
const ctx = { measureText: (txt) => ({ width: txt.length * 7.8 }) }
const sizes = [
  [320, 568],
  [390, 844, 47, 34],
  [430, 932, 59, 34],
  [568, 320],
  [844, 390, 0, 21, 47],
  [932, 430, 0, 21, 59],
  [768, 1024],
  [1363, 936],
]
for (const [w, h, top = 0, bottom = 0, side = 10] of sizes) {
  test('scan tags stay distinct and clear of controls at ' + w + 'x' + h, () => {
    for (const [iw, ih] of [
      [1600, 900],
      [900, 1600],
      [1000, 1000],
    ]) {
      const f = frame(w, h, iw, ih, top, bottom, true)
      f.inset = side
      for (let count = 1; count <= maxTags; count++) {
        const room = { items: Array.from({ length: count }, () => ['Accent chair', 1234.99]) }
        const g = { points: room.items.map((_, i) => [iw * (0.48 + i / 100), ih * 0.56, 0.45, 0.52]) }
        const tags = getTags(ctx, f, room, g, { scanOnly: true })
        assert.equal(tags.length, count)
        for (const [i, b] of tags.entries()) {
          assert.ok(b.tx - b.w / 2 >= side && b.tx + b.w / 2 <= w - side)
          assert.ok(b.ty - b.h / 2 >= Math.max(top, 8) + 44)
          assert.ok(b.ty + b.h / 2 <= h - Math.max(bottom, 10) - (h < 505 ? 56 : 78))
          for (const a of tags.slice(0, i)) {
            assert.ok(Math.abs(a.ty - b.ty) >= b.h || Math.abs(a.tx - b.tx) >= (a.w + b.w) / 2)
          }
          if (w === 390 && iw === 1600 && count === 6)
            assert.ok(b.ty + b.h / 2 < f.y || b.ty - b.h / 2 > f.y + f.dh)
        }
      }
    }
  })
}
