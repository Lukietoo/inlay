import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../dist/segments.mjs'
import { instanceInput, instanceSize, readInstances } from '../dist/instances.mjs'
import { autoTags, maxTags } from '../dist/limits.mjs'

const N = 128,
  A = N * N,
  size = 78
const [FLOOR, TABLE, CHAIR, COFFEE] = [3, 15, 19, 64]
// Boxes use the 128 x 128 grid. Every other cell is wall.
function labels(...boxes) {
  const v = new Float32Array(A * 150)
  v.fill(8, 0, A)
  for (const [x0, y0, x1, y1, k] of boxes)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) v[k * A + y * N + x] = 12
  return v
}
// Fake model output. COCO: chair 62, sofa 63, bed 65, dining table 67.
function output(...objects) {
  const logits = new Float32Array(100 * 91).fill(-8),
    masks = new Float32Array(100 * size * size).fill(-5)
  objects.forEach(([x0, y0, x1, y1, k, score = 4], i) => {
    logits[i * 91 + k] = score
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) * N) / size,
          v = ((y + 0.5) * N) / size
        if (u >= x0 && u < x1 && v >= y0 && v < y1) masks[(i * size + y) * size + x] = 5
      }
  })
  return readInstances(logits, masks)
}

test('touching chairs become separate pieces, each with its own outline', () => {
  const row = labels([10, 60, 100, 100, CHAIR])
  assert.equal(analyze(row, 1000, 1000).objects.length, 1)
  const chairs = output([10, 60, 40, 100, 62], [40, 60, 70, 100, 62], [70, 60, 100, 100, 62])
  const { objects } = analyze(row, 1000, 1000, chairs)
  assert.deepEqual(
    objects.map((o) => o.kind),
    ['chair', 'chair', 'chair'],
  )
  assert.equal(new Set(objects.map((o) => o.path)).size, 3)
  for (const o of objects) assert.ok(o.ax > o.box[0] && o.ax < o.box[2] && o.ay > o.box[1] && o.ay < o.box[3])
})

test('the same object found twice is kept once, and weak or unrelated finds are ignored', () => {
  const found = output([10, 60, 60, 100, 63, 3], [11, 60, 60, 100, 62, 1], [70, 60, 90, 90, 62, -2], [90, 20, 110, 50, 1])
  assert.deepEqual(
    found.map((o) => o.kind),
    ['sofa'],
  )
  assert.throws(() => readInstances(new Float32Array(5), new Float32Array(100)))
})

test('segmentation labels decide what kind of table was outlined', () => {
  const box = [30, 70, 90, 100]
  const kind = (k) => analyze(labels([...box, k]), 1000, 1000, output([...box, 67])).objects.map((o) => o.kind)
  assert.deepEqual(kind(COFFEE), ['coffee'])
  assert.deepEqual(kind(TABLE), ['table'])
})

test('a crowded room stays within the automatic limit', () => {
  assert.ok(autoTags <= maxTags)
  const boxes = Array.from({ length: 16 }, (_, i) => [(i % 4) * 32, 32 * (i >> 2), (i % 4) * 32 + 24, 32 * (i >> 2) + 24])
  const kinds = [62, 63, 65, 67]
  const { objects } = analyze(
    labels([0, 0, 128, 128, FLOOR]),
    1000,
    1000,
    output(...boxes.map((b, i) => [...b, kinds[i % 4]])),
  )
  assert.ok(objects.length >= 8 && objects.length <= autoTags)
})

test('the shared photo shrinks to the second model without shifting', () => {
  const rgba = new Uint8ClampedArray(512 * 512 * 4)
  for (let y = 0; y < 512; y++) for (let x = 256; x < 512; x++) rgba[(y * 512 + x) * 4] = 200
  const small = instanceInput(rgba)
  assert.equal(small.length, instanceSize ** 2 * 4)
  const at = (x) => small[(100 * instanceSize + x) * 4]
  assert.deepEqual([at(0), at(instanceSize / 2 - 2), at(instanceSize / 2 + 1), at(instanceSize - 1)], [0, 0, 200, 200])
})
