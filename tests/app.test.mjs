import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { maxTags } from '../dist/limits.mjs'
import { framing, positionTags } from '../dist/scan-model.mjs'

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
