// Run the deployed ONNX models on raw example images with no authored geometry.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { analyze } from '../dist/segments.mjs'
import { tensorBytes, cutout, describe } from '../dist/features.mjs'
import { planRoom, fitBudget } from '../dist/optimizer.mjs'
import { createCatalog } from '../dist/market.mjs'
import ort from '../dist/models/ort.wasm.min.mjs'
import assert from 'node:assert/strict'
const { loadImage, createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas')
const book = createCatalog(JSON.parse(readFileSync('dist/catalog.json')))
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = new URL('../dist/models/', import.meta.url).href
const load = (name) =>
  ort.InferenceSession.create(readFileSync('dist/models/' + name + '.onnx'), { executionProviders: ['wasm'] })
const seg = await load('seg'),
  mobile = await load('mobile')
async function infer(model, pixels, size) {
  const t = new ort.Tensor('float32', tensorBytes(pixels, size), [1, 3, size, size])
  const out = await model.run({ pixel_values: t })
  const logits = out.logits.data.slice()
  t.dispose()
  out.logits.dispose()
  return logits
}
const paths = process.argv.slice(2)
const samples = ['canyon', 'loft', 'tide'].flatMap((x) => [
  'dist/rooms/' + x + '.png',
  'dist/rooms/' + x + '-tall.png',
])
for (const file of paths.length ? paths : samples) {
  const im = await loadImage(file)
  const ctx = createCanvas(512, 512).getContext('2d')
  ctx.drawImage(im, 0, 0, 512, 512)
  const pixels = ctx.getImageData(0, 0, 512, 512).data
  const { objects } = analyze(await infer(seg, pixels, 512), im.width, im.height)
  for (const obj of objects) {
    const patch = cutout(pixels, im.width, im.height, obj.box, obj.mask)
    obj.feature = describe(await infer(mobile, patch, 224), patch)
    assert.equal(obj.feature.vector.length, 1000)
  }
  const f = planRoom(book, objects)
  console.log(
    file,
    objects.map((o) => o.kind).join(', '),
    '| combinations',
    f.combinations,
    '| min USD',
    f.plans[0]?.total / 100,
    '| under $1500',
    fitBudget(f, 150000)?.total / 100,
  )
  if (!paths.length) assert.ok(f.combinations > 0)
}
await seg.release()
await mobile.release()
