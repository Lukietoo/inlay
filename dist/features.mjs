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
  return { vector: v, tone: tone(rgba) }
}
export function similarity(a, b) {
  if (!a || !b) return 0
  let ab = 0,
    aa = 0,
    bb = 0
  if (a.vector && b.vector) {
    for (let i = 0; i < a.vector.length; i++) {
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
  const color = Math.exp(-brightness / 120 - hue / 80)
  return aa && bb ? (0.67 * ab) / Math.sqrt(aa * bb) + 0.33 * color : color
}
