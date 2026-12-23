import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  framing,
  acquireCamera,
  stopTracks,
  cameraHint,
  luma,
  moved,
  positionTags,
} from '../dist/scan-model.mjs'

test('capture follows object-fit cover, including after a phone rotates', () => {
  const tall = framing(1920, 1080, 390, 844)
  assert.equal(tall.sh, 1080)
  assert.ok(Math.abs(tall.sw - (1080 * 390) / 844) < 1e-6)
  assert.equal(tall.sx + tall.sw / 2, 960)
  const wide = framing(1080, 1920, 844, 390)
  assert.equal(wide.sw, 1080)
  assert.equal(wide.sy + wide.sh / 2, 960)
  assert.equal(framing(0, 0, 390, 844), null)
})
test('a sample image fits in the viewport without cropping the scene', () => {
  const f = framing(1600, 900, 400, 800, true)
  assert.deepEqual(f, { sx: 0, sy: 0, sw: 1600, sh: 900, left: 0, top: 287.5, w: 400, h: 225 })
})
test('camera requests a rear-facing feed and never asks for audio', async () => {
  let stopped = 0
  const stream = { getTracks: () => [1, 2].map(() => ({ stop: () => ++stopped })) }
  const devices = {
    getUserMedia: async (opts) => {
      assert.equal(opts.audio, false)
      assert.equal(opts.video.facingMode.ideal, 'environment')
      return stream
    },
  }
  const result = await acquireCamera(devices, () => true)
  assert.equal(result, stream)
  assert.equal(stopped, 0)
  stopTracks(result)
  assert.equal(stopped, 2)
})
test('a permission grant after cancellation stops every track immediately', async () => {
  let release,
    live = true,
    stops = 0
  const pending = acquireCamera(
    { getUserMedia: () => new Promise((resolve) => (release = resolve)) },
    () => live,
  )
  live = false
  release({
    getTracks: () => [
      {
        stop() {
          ++stops
        },
      },
      {
        stop() {
          ++stops
        },
      },
    ],
  })
  assert.equal(await pending, null)
  assert.equal(stops, 2)
})
test('no device or blocked camera offers an explicit alternative', async () => {
  await assert.rejects(
    acquireCamera(undefined, () => true),
    { name: 'NotSupportedError' },
  )
  for (const name of [
    'NotSupportedError',
    'NotReadableError',
    'NotFoundError',
    'NotAllowedError',
    'AbortError',
    'Other',
  ])
    assert.match(cameraHint({ name }), /photo/i)
})
test('noise does not trigger a rescan, but motion invalidates old detections', () => {
  const a = luma(new Uint8ClampedArray(24 * 18 * 4).fill(96))
  assert.equal(a.length, 432)
  assert.equal(moved(a, null), true)
  assert.equal(
    moved(
      a,
      a.map((x) => x + 3),
    ),
    false,
  )
  assert.equal(
    moved(
      a,
      a.map((x) => x - 38),
    ),
    true,
  )
  assert.equal(
    moved(
      a,
      a.map((x, i) => (i < 74 ? 255 : x)),
    ),
    true,
  )
})
test('markers respect a narrow viewport, avoid the shutter and preserve indices', () => {
  const objects = [
    [0.05, 0.02],
    [0.85, 0.97],
    [0.51, 0.55],
    [0.55, 0.55],
    [0.47, 0.58],
    [0.7, 0.3],
  ].map(([ax, ay]) => ({ ax, ay }))
  for (const [width, height] of [
    [390, 844],
    [1363, 936],
    [844, 390],
  ]) {
    const area = { width, top: 76, bottom: height - 137 }
    const boxes = positionTags(objects, framing(1920, 1080, width, height), area)
    assert.ok(boxes.length >= 4)
    for (const b of boxes) {
      assert.ok(b.left >= 0 && b.left + b.w <= width && b.top >= area.top && b.top + b.h <= area.bottom)
      assert.ok(Math.abs(b.x - objects[b.index].ax * width) < 0.001)
      for (const other of boxes)
        if (other !== b) assert.ok(Math.abs(b.left - other.left) >= b.w || Math.abs(b.top - other.top) >= b.h)
    }
  }
})
