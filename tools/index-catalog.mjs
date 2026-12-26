// Rebuild the local visual index from a reviewed set of Storefront variants.
// Supply a JSON list and a directory of matching 220 px thumbnails named <variant-id>.jpg.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import ort from '../dist/models/ort.wasm.min.mjs'
import { describe, cutout, hasShape, tensorBytes } from '../dist/features.mjs'
const { createCanvas, loadImage } = createRequire(import.meta.url)('@napi-rs/canvas')
const raw = JSON.parse(fs.readFileSync(process.argv[2]))
const input = (raw.items || raw).map(({ tone, vector, ...row }) => row)
const output = process.argv[4] || 'dist/catalog.json'
const cache = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)).items : []
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = new URL('../dist/models/', import.meta.url).href
const model = await ort.InferenceSession.create(fs.readFileSync('dist/models/mobile.onnx'), {
  executionProviders: ['wasm'],
})
const canvas = createCanvas(512, 512),
  ctx = canvas.getContext('2d'),
  items = []
for (const row of input) {
  const cached = cache.find((p) => p.id === row.id && p.photo === row.photo)
  if (cached && hasShape(new Int8Array(Buffer.from(cached.vector, 'base64')))) {
    items.push({ ...row, tone: cached.tone, vector: cached.vector })
    continue
  }
  const path = process.argv[3] + '/' + row.id + '.jpg'
  if (!fs.existsSync(path)) throw Error('Missing catalog photo: ' + path)
  try {
    const im = await loadImage(path)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 512, 512)
    ctx.drawImage(im, 0, 0, 512, 512)
    const rgba = cutout(ctx.getImageData(0, 0, 512, 512).data, im.width, im.height)
    const out = await model.run({
      pixel_values: new ort.Tensor('float32', tensorBytes(rgba, 224), [1, 3, 224, 224]),
    })
    const { tone, vector } = describe(out.logits.data, rgba)
    items.push({ ...row, tone, vector: Buffer.from(vector.buffer).toString('base64') })
  } catch (e) {
    throw Error('Could not index ' + row.id, { cause: e })
  }
}
fs.writeFileSync(
  output,
  JSON.stringify({ date: process.env.CATALOG_DATE || new Date().toISOString().slice(0, 10), items }),
)
console.log(
  items.length,
  'variants in',
  new Set(items.map((p) => p.kind)).size,
  'categories from',
  new Set(items.map((p) => p.host)).size,
  'stores',
)
await model.release()
