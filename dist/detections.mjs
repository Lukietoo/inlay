import { resize } from './instances.mjs'
// Turn D-FINE output into named boxes. It was trained on Objects365, which has
// separate names for coffee tables, nightstands, desks, lamps, mirrors and
// pillows. The other two models confuse or miss many of those.
const classes = 366
export const detectionSize = 640
const names = {
  3: 'chair',
  7: 'lamp',
  10: 'desk',
  13: 'cabinet',
  17: 'art',
  25: 'bench',
  29: 'pillow',
  31: 'vase',
  48: 'stool',
  51: 'sofa',
  61: 'rug',
  76: 'bed',
  80: 'mirror',
  99: 'dining',
  122: 'night',
  168: 'coffee',
  169: 'side',
}
const ids = Object.keys(names).map(Number)

// This model takes plain 0 to 1 color, without the normalization the others use.
export function detectionInput(rgba, from = 512) {
  const pixels = resize(rgba, from, detectionSize),
    area = detectionSize ** 2,
    out = new Float32Array(3 * area)
  for (let i = 0; i < area; i++) for (let c = 0; c < 3; c++) out[c * area + i] = pixels[4 * i + c] / 255
  return out
}
export function overlap(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]),
    h = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (w <= 0 || h <= 0) return 0
  return (w * h) / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h)
}

// Several slots often describe one object. Merge them, keeping the best score
// each name received, because a runner-up name is useful evidence too.
export function readDetections(logits, boxes, minScore = 0.3) {
  const slots = boxes.length / 4
  if (logits.length !== slots * classes) throw Error('Invalid detector output')
  const found = []
  for (let i = 0; i < slots; i++) {
    const scores = {}
    let top = 0
    for (const k of ids) {
      const p = 1 / (1 + Math.exp(-logits[i * classes + k]))
      scores[names[k]] = p
      top = Math.max(top, p)
    }
    if (top < minScore) continue
    const [x, y, w, h] = boxes.subarray(4 * i, 4 * i + 4)
    const clip = (n) => Math.min(1, Math.max(0, n))
    found.push({ box: [clip(x - w / 2), clip(y - h / 2), clip(x + w / 2), clip(y + h / 2)], scores, top })
  }
  const kept = []
  for (const d of found.sort((a, b) => b.top - a.top)) {
    const same = kept.find((o) => overlap(o.box, d.box) > 0.7)
    if (!same) kept.push(d)
    else for (const k in d.scores) same.scores[k] = Math.max(same.scores[k], d.scores[k])
  }
  return kept
}
