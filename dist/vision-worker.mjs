import ort from './models/ort.wasm.min.mjs'
import { analyze } from './segments.mjs'
import { instanceInput, instanceSize, readInstances } from './instances.mjs'
import { detectionInput, detectionSize, readDetections } from './detections.mjs'
import { tensorBytes, cutout, describe, tone } from './features.mjs'
ort.env.wasm.wasmPaths = new URL('./models/', import.meta.url).href
ort.env.wasm.numThreads = 1
ort.env.wasm.proxy = false
const sessions = new Map()
function getModel(name) {
  if (!sessions.has(name))
    sessions.set(
      name,
      (async () => {
        const res = await fetch(new URL('./models/' + name + '.onnx', import.meta.url))
        if (!res.ok) throw Error('Cannot load model')
        const bytes = new Uint8Array(await res.arrayBuffer())
        return ort.InferenceSession.create(bytes, {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        })
      })().catch((e) => {
        sessions.delete(name)
        throw e
      }),
    )
  return sessions.get(name)
}
async function infer(model, rgba, size) {
  const t = new ort.Tensor('float32', tensorBytes(rgba, size), [1, 3, size, size])
  const out = await model.run({ pixel_values: t })
  t.dispose()
  const data = out.logits.data.slice()
  out.logits.dispose()
  return data
}
// The photo-only models are larger downloads. A slow connection gets a simpler
// result instead of a stalled scan, and so does a model that fails to load.
async function optional(name, read) {
  let timer
  try {
    const model = await Promise.race([
      getModel(name),
      new Promise((resolve) => (timer = setTimeout(resolve, 30000))),
    ])
    return model ? await read(model) : []
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}
async function run(model, data, size, read) {
  const t = new ort.Tensor('float32', data, [1, 3, size, size])
  const out = await model.run({ pixel_values: t })
  t.dispose()
  try {
    return read(out)
  } finally {
    for (const value of Object.values(out)) value.dispose()
  }
}
// Outline each seat, bed and table on its own.
const findInstances = (pixels) =>
  optional('pieces', (model) =>
    run(model, tensorBytes(instanceInput(pixels), instanceSize), instanceSize, (out) =>
      readInstances(out.logits.data, out.pred_masks.data),
    ),
  )
// Name furniture by box, including small pieces the other models miss.
const findNames = (pixels) =>
  optional('names', (model) =>
    run(model, detectionInput(pixels), detectionSize, (out) => readDetections(out.logits.data, out.pred_boxes.data)),
  )
async function embed(data, w, h, region) {
  const model = await getModel('mobile')
  const rgba = cutout(data, w, h, region?.box, region?.mask)
  return describe(await infer(model, rgba, 224), rgba)
}
async function call({ id, task, pixels, w, h }) {
  if (task === 'match') return embed(pixels, w, h)
  const model = await getModel('seg')
  self.postMessage({ id, progress: 'Finding furniture…' })
  const labels = await infer(model, pixels, 512)
  let instances = [],
    detections = []
  if (task === 'scan') {
    self.postMessage({ id, progress: 'Outlining each piece…' })
    ;[instances, detections] = await Promise.all([findInstances(pixels), findNames(pixels)])
  }
  const { objects, plane } = analyze(labels, w, h, instances, detections)
  self.postMessage({ id, progress: 'Comparing shapes and colors…' })
  for (const o of objects) {
    try {
      o.feature = await embed(pixels, w, h, o)
    } catch {
      // Keep detections when the second model cannot load.
      o.feature = { tone: tone(cutout(pixels, w, h, o.box, o.mask)) }
    }
    delete o.mask
  }
  return { objects, plane }
}
let queue = Promise.resolve()
self.onmessage = ({ data }) => {
  queue = queue
    .then(() => call(data))
    .then((result) => self.postMessage({ id: data.id, result }))
    .catch((err) => {
      self.postMessage({ id: data.id, error: err.message || 'Recognition failed' })
    })
}
