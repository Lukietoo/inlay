// npm install --no-save @napi-rs/canvas@0.1.100
// python3 tools/eval-rooms.py /tmp/rooms
// MATCH_ROOMS=/tmp/rooms MATCH_SPLIT=dev node --test tests/products.test.mjs
// After freezing the ranking, run the held-out split:
// MATCH_ROOMS=/tmp/rooms node --test tests/products.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createCatalog, names } from '../dist/market.mjs'
import { cutout, describe, hasShape, similarity, tensorBytes } from '../dist/features.mjs'
import { instanceInput, instanceSize, readInstances } from '../dist/instances.mjs'
import { detectionInput, detectionSize, readDetections } from '../dist/detections.mjs'
import { analyze } from '../dist/segments.mjs'

test('Large stores refresh in independent batches without losing offer or tile identity', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const sample = JSON.parse(readFileSync(new URL('../dist/catalog.json', import.meta.url))).items[0]
  const items = Array.from({ length: 501 }, (_, i) => ({
    ...sample,
    id: String(i + 1),
    url: 'https://' + sample.host + '/products/item-' + i,
  }))
  // Asking for one kind still warms the entire shop, including other batches.
  items[500].kind = sample.kind === 'rug' ? 'chair' : 'rug'
  const calls = []
  let truncateSecondBatch = true
  const catalog = createCatalog({ items }, async (_, init) => {
    const { ids } = JSON.parse(init.body).variables
    calls.push(ids)
    const nodes = ids.map((id) => {
      const index = Number(id.split('/').pop()) - 1
      return {
        id,
        availableForSale: index !== 249,
        price: { amount: String(10 + index), currencyCode: 'USD' },
        product: { title: 'Item ' + index, onlineStoreUrl: items[index].url },
        title: 'Default Title',
      }
    })
    if (truncateSecondBatch && ids[0].endsWith('/251')) nodes.pop()
    return Response.json({ data: { nodes } })
  })
  const refresh = () => catalog.refresh([sample.kind])
  await Promise.all([refresh(), refresh()])
  assert.deepEqual(
    calls.map((ids) => ids.length),
    [250, 250, 1],
  )
  assert.deepEqual(
    calls.flat(),
    items.map((p) => 'gid://shopify/ProductVariant/' + p.id),
  )
  assert.equal(catalog.current(items[249]).sold, true)
  assert.equal(catalog.current(items[250]).live, false)
  assert.equal(catalog.current(items[250]).price, sample.price)
  assert.equal(catalog.current(items[500]).price, 51000)
  assert.equal(catalog.current(items[500]).live, true)
  truncateSecondBatch = false
  await catalog.refresh([items[500].kind])
  assert.equal(calls.length, 3)
  t.mock.timers.tick(25000)
  await refresh()
  assert.equal(calls.length, 4)
  assert.deepEqual(calls[3], calls[1])
  for (const [i, item] of items.entries()) {
    const offer = catalog.current(item)
    assert.equal(offer.tile, i)
    if (i !== 249) assert.equal(offer.price, (10 + i) * 100)
  }
})

test('Ranking prefers a similar silhouette with a slight color difference', () => {
  const logits = Float32Array.from({ length: 1000 }, (_, i) => i % 7)
  function rectangle(width, height, gray) {
    const rgba = new Uint8ClampedArray(224 * 224 * 4).fill(255)
    for (let y = 112 - height / 2; y < 112 + height / 2; y++) {
      for (let x = 112 - width / 2; x < 112 + width / 2; x++) {
        const i = 4 * (y * 224 + x)
        rgba.fill(gray, i, i + 3)
      }
    }
    return describe(logits, rgba)
  }
  const wide = rectangle(200, 60, 90)
  const close = rectangle(200, 60, 110)
  const tall = rectangle(60, 200, 90)
  assert.ok(similarity(wide, close) > similarity(wide, tall))
  assert.ok(Math.abs(similarity(wide, wide) - 1) < 1e-6)
  assert.equal(similarity(wide, tall), similarity(tall, wide))
  assert.equal(similarity({ tone: wide.tone }, tall), 1)
  const blank = rectangle(200, 60, 255)
  assert.ok(Number.isFinite(similarity(blank, wide)))
  const legacy = { vector: new Int8Array(1000).fill(1), tone: wide.tone }
  assert.equal(similarity(legacy, wide), similarity(legacy, tall))
})

test('Dark brown furniture is closer to brown than to black', () => {
  const near = (a, b) => similarity({ tone: a }, { tone: b })
  // Colors measured from a held-out room photo and two catalog nightstands. Brown lost here before.
  const cabinet = [49, 26, 8],
    brown = [112, 89, 71],
    black = [34, 34, 34]
  assert.ok(near(cabinet, brown) > near(cabinet, black))
  // Black pieces keep matching black, and lighter pairs are unaffected.
  assert.ok(near([30, 30, 32], black) > near([30, 30, 32], brown))
  assert.equal(near([200, 180, 160], [180, 170, 160]), Math.exp(-10 / 120 - Math.hypot(10, 10) / 80))
  assert.ok(Number.isFinite(near([0, 0, 0], [0, 0, 0])))
})

test('Catalog and study vectors use the same shape encoding as the scanner', () => {
  const read = (name) => JSON.parse(readFileSync(new URL('../dist/' + name, import.meta.url)))
  const products = read('catalog.json').items
  const studies = read('studies.json').flat()
  for (const { vector } of [...products, ...studies]) {
    assert.ok(hasShape(new Int8Array(Buffer.from(vector, 'base64'))))
  }
})

// Measure visible foreground independently of the ranking weights and embeddings.
// Both crops and preview tiles are centered on white at the same resolution.
function grade(kinds, kind, a, b) {
  let intersection = 0,
    union = 0
  const sums = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]
  function foreground(p, i, s) {
    if (Math.min(p[i], p[i + 1], p[i + 2]) > 240) return false
    for (let c = 0; c < 3; c++) s[c] += p[i + c]
    s[3]++
    return true
  }
  for (let i = 0; i < a.length; i += 4) {
    const x = foreground(a, i, sums[0]),
      y = foreground(b, i, sums[1])
    if (x || y) union++
    if (x && y) intersection++
  }
  const [x, y] = sums
  const delta = [0, 1, 2].map((c) => x[c] / x[3] - y[c] / y[3])
  return {
    type: Number(kinds.includes(kind)),
    shape: intersection / (union || 1),
    color: x[3] && y[3] ? 1 - Math.hypot(...delta) / (255 * Math.sqrt(3)) : 0,
  }
}

test('Matching measures type, silhouette overlap and color independently', () => {
  const white = [255, 255, 255, 255],
    black = [0, 0, 0, 255],
    red = [255, 0, 0, 255]
  const a = [...black, ...white]
  assert.deepEqual(grade(['office', 'chair'], 'chair', a, a), { type: 1, shape: 1, color: 1 })
  const score = grade(['office'], 'chair', a, [...red, ...red])
  assert.equal(score.type, 0)
  assert.equal(score.shape, 0.5)
  assert.ok(Math.abs(score.color - (1 - 1 / Math.sqrt(3))) < 1e-6)
  assert.equal(grade(['chair'], 'chair', a, [...white, ...white]).color, 0)
})

const folder = process.env.MATCH_ROOMS
const split = process.env.MATCH_SPLIT ?? 'test'
test(`Compare the top three listings for ${split} room detections`, { skip: !folder }, async (t) => {
  assert.ok(split === 'dev' || split === 'test', 'MATCH_SPLIT must be dev or test')
  const { createCanvas, loadImage, ImageData } = createRequire(import.meta.url)('@napi-rs/canvas')
  const { default: ort } = await import('../dist/models/ort.wasm.min.mjs')
  const asset = (path) => new URL('../dist/' + path, import.meta.url)
  const catalog = createCatalog(JSON.parse(readFileSync(asset('catalog.json'))))
  const atlas = await loadImage(readFileSync(asset('previews.webp')))
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = asset('models/').href
  const load = (name) =>
    ort.InferenceSession.create(readFileSync(asset('models/' + name + '.onnx')), {
      executionProviders: ['wasm'],
    })
  const seg = await load('seg'),
    pieces = await load('pieces'),
    detector = await load('names'),
    mobile = await load('mobile')
  t.after(() => Promise.all([seg, pieces, detector, mobile].map((model) => model.release())))
  async function infer(model, pixels, size) {
    // D-FINE expects 0–1 RGB, unlike the other three models.
    const data = model === detector ? detectionInput(pixels) : tensorBytes(pixels, size)
    const input = new ort.Tensor('float32', data, [1, 3, size, size])
    let out
    try {
      out = await model.run({ pixel_values: input })
      if (model === pieces) return readInstances(out.logits.data, out.pred_masks.data)
      if (model === detector) return readDetections(out.logits.data, out.pred_boxes.data)
      return out.logits.data.slice()
    } finally {
      input.dispose()
      for (const value of Object.values(out ?? {})) value.dispose()
    }
  }
  // Sample by the annotated object, before looking at predictions or products.
  // Take the largest object per kind per room, up to six rooms per kind.
  const rooms = JSON.parse(readFileSync(join(folder, 'rooms.json'))).filter((r) => r.split === split)
  const targets = new Map()
  for (const kind of Object.keys(names)) {
    const largest = rooms
      .map((room) => {
        const obj = room.objects.filter((o) => o.kinds[0] === kind).sort((a, b) => b.area - a.area)[0]
        return { room, obj }
      })
      .filter((x) => x.obj?.area >= 100)
      .sort((a, b) => b.obj.area - a.obj.area)
    for (const { room, obj } of largest.slice(0, 6)) {
      if (!targets.has(room)) targets.set(room, [])
      targets.get(room).push(obj)
    }
  }
  const ctx = createCanvas(512, 512).getContext('2d')
  const crops = []
  for (const [room, objects] of targets) {
    const image = await loadImage(join(folder, room.name + '.jpg'))
    ctx.drawImage(image, 0, 0, 512, 512)
    const pixels = ctx.getImageData(0, 0, 512, 512).data
    const labels = await infer(seg, pixels, 512)
    const instances = await infer(pieces, instanceInput(pixels), instanceSize)
    const detections = await infer(detector, pixels, detectionSize)
    const tags = analyze(labels, image.width, image.height, instances, detections).objects
    const owner = readFileSync(join(folder, room.name + '.gt'))
    for (const obj of objects) {
      const id = room.objects.indexOf(obj)
      let best,
        overlap = 0
      for (const tag of tags) {
        let hit = 0
        for (let i = 0; i < owner.length; i++) if (owner[i] === id && tag.mask[i]) hit++
        const iou = hit / (obj.area + tag.count - hit)
        if (iou > overlap) {
          best = tag
          overlap = iou
        }
      }
      // Require a localized crop but keep classification mistakes in the score.
      if (overlap <= 0.5) continue
      const rgba = cutout(pixels, image.width, image.height, best.box, best.mask)
      const feature = describe(await infer(mobile, rgba, 224), rgba)
      const matches = catalog.find(best.kind, feature).slice(0, 3)
      assert.equal(matches.length, 3, best.kind)
      crops.push({ room: room.name, id, kinds: obj.kinds, rgba, matches })
    }
  }
  assert.ok(crops.length >= 50, 'Need at least 50 localized crops, got ' + crops.length)
  const sheet = createCanvas(4 * 160, 168 * crops.length)
  const c = sheet.getContext('2d'),
    patch = createCanvas(224, 224)
  c.fillStyle = 'white'
  c.fillRect(0, 0, sheet.width, sheet.height)
  c.fillStyle = 'black'
  c.font = '12px sans-serif'
  const percent = (x) => (100 * x).toFixed(2)
  const rows = []
  for (const [i, crop] of crops.entries()) {
    const y = i * 168
    patch.getContext('2d').putImageData(new ImageData(crop.rgba, 224, 224), 0, 0)
    c.drawImage(patch, 0, y, 128, 128)
    c.fillText(crop.room + ' #' + crop.id, 0, y + 141)
    c.fillText(crop.kinds.join('/'), 0, y + 156)
    const ref = c.getImageData(0, y, 128, 128).data
    for (const [j, p] of crop.matches.entries()) {
      const x = (j + 1) * 160
      c.drawImage(atlas, (p.tile % 16) * 128, Math.floor(p.tile / 16) * 128, 128, 128, x, y, 128, 128)
      const scores = grade(crop.kinds, p.kind, ref, c.getImageData(x, y, 128, 128).data)
      c.fillText(p.kind + ' ' + p.id, x, y + 141)
      c.fillText(
        'T / S / C   ' +
          Object.values(scores)
            .map((n) => Math.round(n * 100))
            .join(' / '),
        x,
        y + 156,
      )
      rows.push({
        room: crop.room,
        object: crop.id,
        kinds: crop.kinds,
        kind: p.kind,
        rank: j + 1,
        id: p.id,
        ...scores,
      })
    }
  }
  const means = ['type', 'shape', 'color'].map((k) => rows.reduce((sum, r) => sum + r[k], 0) / rows.length)
  const score = means.reduce((a, b) => a + b) / 3
  const out = join(folder, split === 'dev' ? 'matches-dev' : 'matches')
  writeFileSync(out + '.png', sheet.toBuffer('image/png'))
  writeFileSync(
    out + '.json',
    JSON.stringify({ score, type: means[0], shape: means[1], color: means[2], rows }, null, 2),
  )
  console.log(
    out,
    crops.length,
    'crops,',
    rows.length,
    'matches. Type, shape, color, mean (%)',
    ...means.map(percent),
    percent(score),
  )
})
