// ADE20K -> the product groups represented in our catalog.
const categories = {
  7: 'bed',
  10: 'cabinet',
  15: 'table',
  19: 'chair',
  22: 'art',
  23: 'sofa',
  24: 'shelf',
  27: 'mirror',
  28: 'rug',
  30: 'chair',
  31: 'chair',
  33: 'desk',
  36: 'lamp',
  39: 'pillow',
  44: 'dresser',
  57: 'pillow',
  62: 'shelf',
  64: 'coffee',
  69: 'bench',
  75: 'office',
  85: 'pendant',
  97: 'ottoman',
  100: 'art',
  110: 'stool',
  131: 'throw',
  135: 'vase',
}
const priorities = {
  sofa: 3.6,
  bed: 3,
  chair: 2,
  office: 2.5,
  coffee: 2.5,
  desk: 2,
  table: 1.4,
  rug: 0.75,
  art: 1.5,
  lamp: 3.5,
  floor: 3.5,
  pendant: 2,
  night: 2,
  shelf: 0.42,
  bench: 2,
  pillow: 0.25,
  cabinet: 0.65,
}
const N = 128,
  A = N * N
const cols = (i) => i % N,
  rows = (i) => Math.floor(i / N)
const clamp = (n, a, b) => Math.min(Math.max(n, a), b)

function outline(mask, w, h) {
  // Trace exterior edges of each connected component. Interior gaps remain
  // background for matching. Smooth staircase artifacts before scaling the path.
  const next = new Map(),
    stride = N + 1
  for (let i = 0; i < A; i++)
    if (mask[i]) {
      const x = cols(i),
        s = i + rows(i)
      if (!mask[i - N]) next.set(s, s + 1)
      if (x === N - 1 || !mask[i + 1]) next.set(s + 1, s + stride + 1)
      if (!mask[i + N]) next.set(s + 1 + stride, s + stride)
      if (!x || !mask[i - 1]) next.set(s + stride, s)
    }
  let border = []
  while (next.size) {
    let s = next.keys().next().value
    const pts = []
    while (next.has(s)) {
      pts.push([s % stride, Math.floor(s / stride)])
      let t = next.get(s)
      next.delete(s)
      s = t
    }
    if (pts.length > border.length) border = pts
  }
  const len = border.length
  let d = ''
  for (let i = 0; i < len; i += 2) {
    const a = border[(i + len - 1) % len],
      b = border[i],
      c = border[(i + 1) % len]
    const x = ((a[0] + 2 * b[0] + c[0]) * w) / N / 4,
      y = ((a[1] + 2 * b[1] + c[1]) * h) / N / 4
    d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)
  }
  return d + 'Z'
}
function anchor(mask, ids, cx, cy) {
  // Favor a point deep inside the silhouette so a table or cushion can
  // occlude the geometric center without stealing the item's leader line.
  let best = -1,
    index = ids[0]
  const dt = new Uint8Array(A)
  for (let i = 0; i < A; i++) if (mask[i]) dt[i] = 1 + Math.min(cols(i) ? dt[i - 1] : 0, dt[i - N] || 0)
  for (let i = A - 1; i >= 0; i--)
    if (mask[i]) {
      dt[i] = Math.min(dt[i], 1 + Math.min(cols(i) === N - 1 ? 0 : dt[i + 1], dt[i + N] || 0))
      const score = dt[i] - 0.12 * Math.hypot(cols(i) - cx, rows(i) - cy)
      if (score > best) {
        best = score
        index = i
      }
    }
  return [(cols(index) + 0.5) / N, (rows(index) + 0.5) / N]
}
export function analyze(values, w, h) {
  if (values.length !== 150 * A) throw Error('Invalid segmentation output')
  const labels = new Uint8Array(A),
    conf = new Float32Array(A),
    kindAt = []
  let wall = 0,
    floor = 0,
    ceiling = 0
  for (let i = 0; i < A; i++) {
    let label = 0,
      hi = -Infinity,
      second = -Infinity
    for (let j = 0; j < 150; j++) {
      const v = values[j * A + i]
      if (v > hi) {
        second = hi
        hi = v
        label = j
      } else if (v > second) second = v
    }
    labels[i] = label
    conf[i] = hi - second
    kindAt[i] = categories[label]
    if (!label) wall++
    if (label === 3) floor++
    if (label === 5) ceiling++
  }
  const deskPixels = labels.reduce((total, k) => total + Number(k === 33), 0)
  if (deskPixels > 92) for (let i = 0; i < A; i++) if (labels[i] === 15) kindAt[i] = 'desk'
  const list = [],
    seen = new Uint8Array(A)
  for (let i = 0; i < A; i++) {
    if (seen[i] || !kindAt[i]) continue
    let kind = kindAt[i],
      x0 = N,
      y0 = N,
      x1 = 0,
      y1 = 0,
      certainty = 0
    const ids = [i]
    seen[i] = 1
    for (let k = 0; k < ids.length; k++) {
      const p = ids[k],
        x = cols(p),
        y = rows(p)
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x + 1)
      y1 = Math.max(y1, y + 1)
      certainty += conf[p]
      for (const q of [p - N, p + N, x ? p - 1 : -1, x < N - 1 ? p + 1 : -1]) {
        if (seen[q] || kindAt[q] !== kind) continue
        seen[q] = 1
        ids.push(q)
      }
    }
    const count = ids.length
    const minArea =
      {
        lamp: 25,
        vase: 28,
        pendant: 25,
        stool: 38,
        coffee: 45,
        chair: 45,
        desk: 55,
        pillow: 80,
        bed: 270,
        sofa: 145,
        rug: 110,
        shelf: 155,
        cabinet: 115,
      }[kind] || 59
    if (
      count < minArea ||
      certainty / count < (kind === 'desk' ? 0.22 : 0.46) ||
      x1 - x0 < 4 ||
      y1 - y0 < 4 ||
      count > A * 0.88
    )
      continue
    const mask = new Uint8Array(A)
    for (const u of ids) mask[u] = 1
    const cx = (x1 + x0) / 2,
      cy = (y1 + y0) / 2
    const [ax, ay] = anchor(mask, ids, cx, cy)
    const aspect = ((x1 - x0) * w) / ((y1 - y0) * h)
    if (kind === 'lamp' && cy < 41) kind = 'pendant'
    if (
      kind === 'lamp' &&
      (y1 - y0 > 37 || y1 > 91 || ((ax < 0.25 || ax > 0.75) && ay < 0.46 && aspect > 0.7 && aspect < 1.35))
    )
      kind = 'floor'
    if (kind === 'stool' && aspect > 2.3) kind = 'bench'
    if (kind === 'table' && count < 170 && aspect < 2.6) kind = 'night'
    list.push({
      kind,
      box: [x0 / N, y0 / N, x1 / N, y1 / N],
      mask,
      ax,
      ay,
      count,
      certainty: certainty / count,
    })
  }
  const hasDesk = list.some((o) => o.kind === 'desk'),
    hasBed = list.some((o) => o.kind === 'bed'),
    hasSofa = list.some((o) => o.kind === 'sofa')
  for (const o of list) {
    if (o.kind === 'stool' && hasBed) o.kind = 'bench'
    if ((o.kind === 'bench' || o.kind === 'stool') && hasDesk) o.kind = 'office'
    if (o.kind === 'table' && hasDesk) o.kind = 'desk'
    if (o.kind === 'table' && hasSofa && o.ay > 0.56) o.kind = 'coffee'
    if (o.kind === 'table' && hasBed && o.count < 380) o.kind = 'night'
    if (o.kind === 'chair' && hasDesk && !hasSofa) o.kind = 'office'
    if (o.kind === 'bed' && hasSofa && o.count < 400) o.kind = 'sofa'
    o.score = Math.sqrt(o.count) * (priorities[o.kind] || 1) * clamp(o.certainty, 1, 3)
  }
  const objects = []
  if (
    (wall + ceiling + floor) / A > 0.045 ||
    list.some((o) => ['sofa', 'desk', 'bed', 'table'].includes(o.kind) && o.count > 800)
  ) {
    for (const obj of list.sort((a, b) => b.score - a.score)) {
      const same = objects.filter((o) => o.kind === obj.kind)
      if (same.length && (obj.kind !== 'chair' || same.length >= 2 || same[0].count > 3 * obj.count)) continue
      if (objects.some((o) => Math.hypot(o.ax - obj.ax, o.ay - obj.ay) < 0.085)) continue
      if (obj.kind === 'pillow' && objects.length >= 3) continue
      obj.path = outline(obj.mask, w, h)
      objects.push(obj)
      if (objects.length === 6) break
    }
  }
  // Estimate the floor junction from visible floor pixels in each column.
  const lines = []
  for (let x = 0; x < N; x++) {
    for (let y = 50; y < 122; y++)
      if (labels[y * N + x] === 3 || labels[y * N + x] === 28) {
        lines.push(y)
        break
      }
  }
  lines.sort((a, b) => a - b)
  const horizon = clamp((lines[Math.floor(lines.length * 0.25)] || 88) / 128, 0.53, 0.81)
  return {
    objects,
    plane: [w * 0.16, h * 0.125, w * 0.84, h * horizon, w * 0.5, h * 0.43, Math.min(w, h) * 0.089],
  }
}
