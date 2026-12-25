// Turn RF-DETR output into one mask per object. SegFormer paints touching
// chairs as a single region. This model separates them.
const N = 128,
  A = N * N,
  classes = 91,
  slots = 100
export const instanceSize = 312

// The page sends one 512 x 512 image for every model. Resize it for this one.
export const instanceInput = (rgba, from = 512) => resize(rgba, from, instanceSize)
export function resize(rgba, from, size) {
  const out = new Uint8ClampedArray(size * size * 4),
    step = from / size
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * step - 0.5,
      top = Math.max(0, Math.floor(v)),
      low = Math.min(from - 1, top + 1),
      q = Math.max(0, v - top)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * step - 0.5,
        left = Math.max(0, Math.floor(u)),
        right = Math.min(from - 1, left + 1),
        p = Math.max(0, u - left)
      for (let c = 0; c < 4; c++)
        out[(y * size + x) * 4 + c] =
          (rgba[(top * from + left) * 4 + c] * (1 - p) + rgba[(top * from + right) * 4 + c] * p) * (1 - q) +
          (rgba[(low * from + left) * 4 + c] * (1 - p) + rgba[(low * from + right) * 4 + c] * p) * q
    }
  }
  return out
}
const products = { 62: 'chair', 63: 'sofa', 65: 'bed', 67: 'table', 86: 'vase' }

// Read a small mask at the center of each cell on the 128 x 128 grid.
function enlarge(data, offset, size) {
  const mask = new Uint8Array(A)
  let count = 0
  for (let y = 0; y < N; y++) {
    const v = Math.min(size - 1, Math.max(0, ((y + 0.5) * size) / N - 0.5)),
      top = Math.floor(v),
      low = Math.min(size - 1, top + 1),
      q = v - top
    for (let x = 0; x < N; x++) {
      const u = Math.min(size - 1, Math.max(0, ((x + 0.5) * size) / N - 0.5)),
        left = Math.floor(u),
        right = Math.min(size - 1, left + 1),
        p = u - left
      const at = (row, col) => data[offset + row * size + col]
      const value =
        (at(top, left) * (1 - p) + at(top, right) * p) * (1 - q) +
        (at(low, left) * (1 - p) + at(low, right) * p) * q
      if (value > 0) {
        mask[y * N + x] = 1
        count++
      }
    }
  }
  return { mask, count }
}

export function readInstances(logits, masks, minScore = 0.4) {
  if (logits.length !== slots * classes) throw Error('Invalid instance output')
  const size = Math.sqrt(masks.length / slots),
    found = []
  if (!Number.isInteger(size)) throw Error('Invalid instance masks')
  for (let i = 0; i < slots; i++) {
    let best = 0
    for (let k = 1; k < classes; k++) if (logits[i * classes + k] > logits[i * classes + best]) best = k
    const score = 1 / (1 + Math.exp(-logits[i * classes + best]))
    if (score >= minScore && products[best]) found.push({ i, score, kind: products[best] })
  }
  const kept = []
  for (const { i, score, kind } of found.sort((a, b) => b.score - a.score)) {
    const { mask, count } = enlarge(masks, i * size * size, size)
    if (count < 45) continue
    // Two names for one object: keep the more confident one.
    const repeated = kept.some((other) => {
      let both = 0
      for (let j = 0; j < A; j++) both += mask[j] & other.mask[j]
      return both > 0.7 * Math.min(count, other.count)
    })
    if (!repeated) kept.push({ kind, score, mask, count })
  }
  return kept
}
