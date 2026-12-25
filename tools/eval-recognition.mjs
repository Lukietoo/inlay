// Score the deployed recognition pipeline against labeled rooms.
// Build the photo folder first with tools/eval-rooms.py.
//   node tools/eval-recognition.mjs /tmp/rooms [test|dev|all]
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { analyze } from '../dist/segments.mjs'
import { tensorBytes } from '../dist/features.mjs'
import { instanceInput, instanceSize, readInstances } from '../dist/instances.mjs'
import { detectionInput, detectionSize, readDetections } from '../dist/detections.mjs'
import ort from '../dist/models/ort.wasm.min.mjs'
const { loadImage, createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas')
const folder = process.argv[2] || 'rooms',
  split = process.argv[3] || 'test'
const rooms = JSON.parse(readFileSync(folder + '/rooms.json')).filter(
  (r) => split === 'all' || r.split === split,
)
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = new URL('../dist/models/', import.meta.url).href
const load = (name) =>
  ort.InferenceSession.create(readFileSync(new URL('../dist/models/' + name + '.onnx', import.meta.url)), {
    executionProviders: ['wasm'],
  })
const model = await load('seg'),
  pieces = await load('pieces'),
  names = await load('names')
const cells = 128 * 128
// Smallest share of the photo a piece must cover before missing it counts.
const smallest = { lamp: 0.004, vase: 0.004, floor: 0.006, pendant: 0.006, art: 0.01, pillow: 0.01, mirror: 0.01 }
let tags = 0,
  right = 0,
  fitted = 0,
  wanted = 0,
  found = 0
const mistakes = new Map()
for (const room of rooms) {
  const image = await loadImage(folder + '/' + room.name + '.jpg')
  const ctx = createCanvas(512, 512).getContext('2d')
  ctx.drawImage(image, 0, 0, 512, 512)
  const pixels = ctx.getImageData(0, 0, 512, 512).data
  const input = new ort.Tensor('float32', tensorBytes(pixels, 512), [1, 3, 512, 512])
  const { logits } = await model.run({ pixel_values: input })
  const small = new ort.Tensor('float32', tensorBytes(instanceInput(pixels), instanceSize), [
    1,
    3,
    instanceSize,
    instanceSize,
  ])
  const outlines = await pieces.run({ pixel_values: small })
  const instances = readInstances(outlines.logits.data, outlines.pred_masks.data)
  small.dispose()
  for (const value of Object.values(outlines)) value.dispose()
  const wide = new ort.Tensor('float32', detectionInput(pixels), [1, 3, detectionSize, detectionSize])
  const named = await names.run({ pixel_values: wide })
  const detections = readDetections(named.logits.data, named.pred_boxes.data)
  wide.dispose()
  for (const value of Object.values(named)) value.dispose()
  const { objects } = analyze(logits.data, image.width, image.height, instances, detections)
  input.dispose()
  logits.dispose()
  const owner = readFileSync(folder + '/' + room.name + '.gt')
  const hits = new Set()
  for (const tag of objects) {
    // A tag is judged by whichever labeled object fills most of its outline.
    const votes = new Map()
    for (let i = 0; i < cells; i++) {
      if (!tag.mask[i]) continue
      const obj = room.objects[owner[i]]
      const key = obj ? obj.kinds.join('/') || '(' + obj.name + ')' : '(unlabeled)'
      votes.set(key, (votes.get(key) || 0) + 1)
    }
    const actual = [...votes].sort((a, b) => b[1] - a[1])[0][0]
    tags++
    if (actual.split('/').includes(tag.kind)) {
      right++
      // Outline fit: shared area over combined area, for the best labeled object.
      let area = 0
      const shared = new Map()
      for (let i = 0; i < cells; i++) {
        if (!tag.mask[i]) continue
        area++
        if (room.objects[owner[i]]?.kinds.includes(tag.kind)) shared.set(owner[i], (shared.get(owner[i]) || 0) + 1)
      }
      const [id, both] = [...shared].sort((a, b) => b[1] - a[1])[0]
      if (both / (area + room.objects[id].area - both) >= 0.7) fitted++
      for (const k of actual.split('/')) hits.add(k)
    } else {
      const key = actual + ' tagged as ' + tag.kind
      mistakes.set(key, (mistakes.get(key) || 0) + 1)
    }
  }
  const present = new Set(
    room.objects
      .filter((o) => o.kinds.length && o.area / cells >= (smallest[o.kinds[0]] ?? 0.015))
      .map((o) => o.kinds[0]),
  )
  for (const kind of present) {
    wanted++
    if (hits.has(kind)) found++
  }
}
const percent = (a, b) => ((100 * a) / b).toFixed(1) + '% (' + a + ' of ' + b + ')'
console.log(rooms.length + ' rooms, ' + split + ' split')
console.log('Tags with the right label:', percent(right, tags))
console.log('Tags with the right label and a close outline:', percent(fitted, tags))
console.log('Visible furniture types found:', percent(found, wanted))
for (const [name, n] of [...mistakes].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(n, name)
await model.release()
await pieces.release()
await names.release()
