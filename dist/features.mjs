// ImageNet normalization shared by both models and the catalog indexer.
export function tensorBytes(rgba, w) {
  const area = w * w,
    a = new Float32Array(area * 3)
  for (let i = 0; i < area; i++) {
    a[i] = (rgba[4 * i] / 255 - 0.485) / 0.229
    a[i + area] = (rgba[4 * i + 1] / 255 - 0.456) / 0.224
    a[i + 2 * area] = (rgba[4 * i + 2] / 255 - 0.406) / 0.225
  }
  return a
}
// Reproject a rectangular crop of the input onto a white model canvas.
// Logical source dimensions undo the square resize used during segmentation.
export function cutout(pixels, w, h, box = null, mask = null) {
  const [x, y, r, b] = box || [0, 0, 1, 1]
  const size = 224,
    rgba = new Uint8ClampedArray(size * size * 4)
  rgba.fill(255)
  const scale = (size - 12) / Math.max((r - x) * w, (b - y) * h)
  const left = (size - (r - x) * w * scale) / 2,
    top = (size - (b - y) * h * scale) / 2
  for (let j = Math.ceil(top); j < size - top; j++)
    for (let i = Math.ceil(left); i < size - left; i++) {
      const u = Math.min(511, Math.floor(512 * (x + (i - left) / scale / w)))
      const v = Math.min(511, Math.floor(512 * (y + (j - top) / scale / h)))
      if (mask && !mask[(v >> 2) * 128 + (u >> 2)]) continue
      const s = (v * 512 + u) * 4,
        d = (j * size + i) * 4
      rgba[d] = pixels[s]
      rgba[d + 1] = pixels[s + 1]
      rgba[d + 2] = pixels[s + 2]
    }
  return rgba
}
export function tone(p) {
  // Trim the white matte and specular highlights, then sample the middle tones.
  const cols = []
  for (let i = 0; i < p.length; i += 32) {
    if (Math.min(p[i], p[i + 1], p[i + 2]) > 240 || Math.max(p[i], p[i + 1], p[i + 2]) < 12) continue
    cols.push([p[i], p[i + 1], p[i + 2]])
  }
  if (!cols.length) return [242, 242, 242]
  cols.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])
  return cols[Math.floor(cols.length * 0.48)]
}
// Keep the 1,000-byte signature. Reserve the tail for a 14 × 14 silhouette
// and a format marker outside the old classifier's [-127, 127] range.
const grid = 14
const shapeStart = 1000 - grid * grid - 1
export function hasShape(vector) {
  return vector?.length === 1000 && vector[999] === -128
}

function addShape(vector, rgba) {
  // Each cell records how much of a 16 × 16 block is off the white matte.
  const counts = new Uint16Array(grid * grid)
  for (let y = 0; y < 224; y++) {
    for (let x = 0; x < 224; x++) {
      const i = (y * 224 + x) * 4
      if (Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) <= 240) counts[(y >> 4) * grid + (x >> 4)]++
    }
  }
  for (let i = 0; i < counts.length; i++) vector[shapeStart + i] = Math.round((127 * counts[i]) / 256)
  vector[999] = -128
}

export function describe(logits, rgba) {
  // The classifier response is a compact visual signature. Centering and L2
  // normalization let two items be compared with a dot product.
  let mean = 0,
    mag = 0
  for (const n of logits) mean += n / logits.length
  for (const n of logits) mag += (n - mean) ** 2
  const v = Int8Array.from(logits, (n) =>
    Math.max(-127, Math.min(127, Math.round(((n - mean) * 490) / (Math.sqrt(mag) || 1)))),
  )
  if (v.length === 1000 && rgba.length === 224 * 224 * 4) addShape(v, rgba)
  return { vector: v, tone: tone(rgba) }
}
export function similarity(a, b) {
  if (!a || !b) return 0
  let ab = 0,
    aa = 0,
    bb = 0
  const shapeA = hasShape(a.vector),
    shapeB = hasShape(b.vector)
  if (a.vector && b.vector) {
    // During a cache transition compare only classifier bytes common to both.
    const end = Math.min(a.vector.length, b.vector.length, shapeA || shapeB ? shapeStart : Infinity)
    for (let i = 0; i < end; i++) {
      let x = a.vector[i],
        y = b.vector[i]
      ab += x * y
      aa += x * x
      bb += y * y
    }
  }
  const delta = a.tone.map((c, i) => c - b.tone[i])
  const brightness = Math.abs(delta[0] + delta[1] + delta[2]) / 3
  const hue = Math.hypot(delta[0] - delta[1], delta[1] - delta[2])
  // Dark colors sit close together in RGB, so dark brown looks almost black.
  // Count the tint up to twice as much as the pair gets darker.
  const peak = (Math.max(...a.tone) + Math.max(...b.tone)) / 2
  const tint = Math.min(2, Math.max(1, 140 / Math.max(1, peak)))
  const color = Math.exp(-brightness / 120 - (hue * tint) / 80)
  if (!aa || !bb) return color
  const visual = ab / Math.sqrt(aa * bb)
  if (shapeA && shapeB) {
    // Soft intersection over union preserves partial coverage at the edges.
    let shared = 0,
      left = 0,
      right = 0
    for (let i = shapeStart; i < 999; i++) {
      left += a.vector[i]
      right += b.vector[i]
      shared += Math.min(a.vector[i], b.vector[i])
    }
    if (left && right) {
      const shape = shared / (left + right - shared)
      return 0.4 * shape + 0.4 * color + 0.2 * visual
    }
  }
  return 0.67 * visual + 0.33 * color
}
