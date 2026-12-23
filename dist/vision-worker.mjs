import ort from './models/ort.wasm.min.mjs'
import { analyze } from './segments.mjs'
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
async function embed(data, w, h, region) {
  const model = await getModel('mobile')
  const rgba = cutout(data, w, h, region?.box, region?.mask)
  return describe(await infer(model, rgba, 224), rgba)
}
async function call({ id, task, pixels, w, h }) {
  if (task === 'match') return embed(pixels, w, h)
  const model = await getModel('seg')
  self.postMessage({ id, progress: 'Finding furniture…' })
  const { objects, plane } = analyze(await infer(model, pixels, 512), w, h)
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
