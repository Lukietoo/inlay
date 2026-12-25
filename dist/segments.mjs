import { autoTags } from './limits.mjs'
import { overlap } from './detections.mjs'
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
  35: 'cabinet',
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
  99: 'cabinet',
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
// Classes that sell as the same product share one score. An armchair split
// between "chair", "armchair" and "seat" would otherwise lose to its rivals.
const groupOf = Array.from({ length: 150 }, (_, j) => {
  const same = Object.keys(categories).find((k) => categories[k] === categories[j])
  return categories[j] ? Number(same) : j
})
// Surfaces a table lamp stands on. Shelves are left out because they are often
// the wall behind a floor lamp.
const supports = new Set([10, 15, 33, 44, 64, 99])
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
// The model has one lamp class. Hanging lamps start near the ceiling. A lamp
// with a surface under it is a table lamp. A floor lamp has only floor there.
function lampKind(labels, x0, y0, x1, y1) {
  if (y0 < 16 && y1 < 50) return 'pendant'
  const mid = Math.floor((x0 + x1) / 2)
  if (y1 < N / 2 && labels[Math.max(0, y0 - 2) * N + mid] === 5) return 'pendant'
  for (let y = y1; y < N; y++) {
    const below = labels[y * N + mid]
    if (supports.has(below)) return 'lamp'
    if (below === 3 || below === 28) return 'floor'
  }
  return 'lamp'
}
// The model calls most small tables "table". The furniture around one says
// whether it is a nightstand, a coffee table, a desk or a dining table.
function tableKind(o, { hasDesk, hasSofa, bedArea, hasCoffee }) {
  const aspect = (o.box[2] - o.box[0]) / (o.box[3] - o.box[1])
  if (bedArea > 800) return 'night'
  if (hasDesk) return 'desk'
  if (hasSofa && o.ay > 0.56) return hasCoffee && o.count < 350 ? 'night' : 'coffee'
  return o.count < 170 && aspect < 2.6 ? 'night' : 'table'
}
// Combine the two models. Separate outlines win for seats, beds and tables.
// The segmentation labels then say what sort of table or seat each one is.
const separated = new Set(['sofa', 'chair', 'office', 'stool', 'ottoman', 'bench', 'bed', 'coffee', 'desk', 'table', 'vase'])
function fuse(list, instances, labels) {
  const covered = new Uint8Array(A),
    extra = []
  for (const { kind: name, mask, score } of instances) {
    const ids = [],
      votes = new Map()
    let x0 = N,
      y0 = N,
      x1 = 0,
      y1 = 0
    for (let i = 0; i < A; i++) {
      if (!mask[i]) continue
      ids.push(i)
      const k = categories[labels[i]]
      votes.set(k, (votes.get(k) || 0) + 1)
      x0 = Math.min(x0, cols(i))
      y0 = Math.min(y0, rows(i))
      x1 = Math.max(x1, cols(i) + 1)
      y1 = Math.max(y1, rows(i) + 1)
    }
    const part = (k) => (votes.get(k) || 0) / ids.length
    let kind = name
    if (name === 'table') {
      if (part('cabinet') + part('dresser') + part('shelf') > 0.5) continue
      if (part('coffee') > 0.3) kind = 'coffee'
      else if (part('desk') > 0.3) kind = 'desk'
    }
    if (name === 'chair') kind = ['office', 'ottoman', 'stool', 'bench'].find((k) => part(k) > 0.5) || kind
    if (name === 'sofa' && part('bed') > 0.6) kind = 'bed'
    for (const i of ids) covered[i] = 1
    const [ax, ay] = anchor(mask, ids, (x0 + x1) / 2, (y0 + y1) / 2)
    extra.push({
      kind,
      box: [x0 / N, y0 / N, x1 / N, y1 / N],
      mask,
      ax,
      ay,
      count: ids.length,
      certainty: 1 + 2 * score,
    })
  }
  const rest = list.filter((o) => {
    if (!separated.has(o.kind)) return true
    let hidden = 0
    for (let i = 0; i < A; i++) hidden += o.mask[i] & covered[i]
    return hidden < 0.4 * o.count
  })
  return [...extra, ...rest]
}
// The detector's own name for an object, and the kinds each name can stand for.
const nameOf = (scores) => Object.keys(scores).reduce((a, b) => (scores[b] > scores[a] ? b : a))
const meanings = {
  desk: ['desk', 'table'],
  dining: ['table'],
  side: ['night', 'coffee'],
  cabinet: ['cabinet', 'dresser', 'shelf'],
  lamp: ['lamp', 'floor', 'pendant'],
  chair: ['chair', 'office'],
  stool: ['stool', 'ottoman'],
  bench: ['bench', 'ottoman'],
}
// Adding an object nothing else found takes a confident score. Its scores for
// "desk" and "side table" are too loose to add anything on their own.
const needed = {
  bench: 0.57,
  stool: 0.57,
  art: 0.57,
  vase: 0.57,
  mirror: 0.57,
  coffee: 0.57,
  dining: 0.57,
  rug: 0.67,
  cabinet: 0.67,
  bed: 0.67,
  sofa: 0.67,
  chair: 0.67,
  pillow: 0.7,
  night: 0.77,
  lamp: 0.82,
}
// Kinds the detector rarely misses. If it sees nothing, a weak guess is wrong.
const wellKnown = new Set(['night', 'lamp', 'bed', 'chair', 'office', 'vase', 'rug'])
// Settle which sort of table this is from the detector's scores.
function tableName(scores, kind) {
  const { desk, dining, night, coffee } = scores
  const upright = Math.max(desk, dining)
  if (kind === 'night' && upright > 0.55 && night < 0.68 * upright) return dining > 0.12 ? 'table' : 'desk'
  if (kind === 'coffee' && coffee < 0.45 && (dining > 0.3 || (desk > 0.55 && coffee < 0.3 * desk))) return 'table'
  return kind
}
// Cut an object out of its box. A pixel belongs to it when the segmentation
// model rates one of the object's own classes close to the best class there.
function carve(box, wanted, odds) {
  const x0 = Math.max(0, Math.round(box[0] * N)),
    y0 = Math.max(0, Math.round(box[1] * N)),
    x1 = Math.min(N, Math.round(box[2] * N)),
    y1 = Math.min(N, Math.round(box[3] * N))
  const mask = new Uint8Array(A),
    ids = []
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * N + x
      if (odds(i, wanted) < -2) continue
      mask[i] = 1
      ids.push(i)
    }
  return { mask, ids, x0, y0, x1, y1 }
}
// Every table class, since the segmentation model mixes them up.
const surfaces = [10, 15, 33, 44, 64, 99]
// Attach detector scores to pieces already found, and add the ones they missed.
function addDetections(list, detections, { labels, kindAt, odds }) {
  for (const { box, scores } of detections) {
    const name = nameOf(scores),
      kinds = meanings[name] || [name]
    let near = null,
      match = 0.5
    for (const o of list) {
      const amount = overlap(o.box, box)
      if (amount <= match) continue
      near = o
      match = amount
    }
    if (near) {
      if (!near.seen || match > near.seen.match) near.seen = { box, scores, match }
      continue
    }
    if (!needed[name] || scores[name] < needed[name]) continue
    const wanted = new Set(
      Object.keys(categories)
        .map(Number)
        .filter((j) => kinds.includes(categories[j])),
    )
    if (['dining', 'night', 'coffee'].includes(name)) for (const j of surfaces) wanted.add(j)
    const { mask, ids, x0, y0, x1, y1 } = carve(box, wanted, odds)
    if (ids.length < 25 || x1 - x0 < 3 || y1 - y0 < 3) continue
    if (ids.length < 0.3 * (x1 - x0) * (y1 - y0)) continue
    // Skip it when one of the pieces already covers most of it.
    const taken = list.some((o) => {
      let both = 0
      for (const i of ids) both += o.mask[i]
      return both > 0.5 * ids.length && (kinds.includes(o.kind) || both > 0.6 * o.count)
    })
    if (taken) continue
    let kind = kinds[0]
    if (name === 'lamp') kind = lampKind(labels, x0, y0, x1, y1)
    if (name === 'cabinet') {
      const votes = { cabinet: 0, dresser: 0, shelf: 0 }
      for (const i of ids) if (kindAt[i] in votes) votes[kindAt[i]]++
      kind = nameOf(votes)
    }
    const [ax, ay] = anchor(mask, ids, (x0 + x1) / 2, (y0 + y1) / 2)
    list.push({
      kind,
      box: [x0 / N, y0 / N, x1 / N, y1 / N],
      mask,
      ax,
      ay,
      count: ids.length,
      certainty: 1 + scores[name],
      seen: { box, scores, match: 1, added: true },
    })
  }
}
// A floor lamp is much taller than it is wide.
function isShort({ box: [x0, y0, x1, y1] }, w, h) {
  return (y1 - y0) * h < 2.5 * (x1 - x0) * w
}
// Matching sets are common. Tag several, but leave space for other furniture.
const repeats = { chair: 4, office: 2, night: 2, lamp: 2, floor: 2, pendant: 2, art: 2, sofa: 2, bed: 2, stool: 2 }
export function analyze(values, w, h, instances = [], detections = []) {
  if (values.length !== 150 * A) throw Error('Invalid segmentation output')
  const labels = new Uint8Array(A),
    conf = new Float32Array(A),
    kindAt = []
  let wall = 0,
    floor = 0,
    ceiling = 0
  const share = new Float64Array(150)
  for (let i = 0; i < A; i++) {
    let hi = -Infinity
    for (let j = 0; j < 150; j++) hi = Math.max(hi, values[j * A + i])
    share.fill(0)
    for (let j = 0; j < 150; j++) {
      const gap = values[j * A + i] - hi
      if (gap > -12) share[groupOf[j]] += Math.exp(gap)
    }
    let label = 0,
      second = 0
    for (let j = 1; j < 150; j++) if (share[j] > share[label]) label = j
    for (let j = 0; j < 150; j++) if (j !== label) second = Math.max(second, share[j])
    labels[i] = label
    conf[i] = Math.log(share[label] / Math.max(second, 1e-9))
    kindAt[i] = categories[label]
    if (!label) wall++
    if (label === 3) floor++
    if (label === 5) ceiling++
  }
  const deskPixels = labels.reduce((total, k) => total + Number(k === 33), 0)
  if (deskPixels > 92) for (let i = 0; i < A; i++) if (labels[i] === 15) kindAt[i] = 'desk'
  const regions = [],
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
      certainty / count < (kind === 'desk' ? 0.22 : 0.6) ||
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
    if (kind === 'lamp') kind = lampKind(labels, x0, y0, x1, y1)
    if (kind === 'stool' && aspect > 2.3) kind = 'bench'
    regions.push({
      kind,
      box: [x0 / N, y0 / N, x1 / N, y1 / N],
      mask,
      ax,
      ay,
      count,
      certainty: certainty / count,
    })
  }
  const list = fuse(regions, instances, labels)
  // How strongly a pixel resembles the wanted classes, against everything else.
  const odds = (i, wanted) => {
    let own = -Infinity,
      other = -Infinity
    for (let j = 0; j < 150; j++) {
      const v = values[j * A + i]
      if (wanted.has(j)) own = Math.max(own, v)
      else other = Math.max(other, v)
    }
    return own - other
  }
  addDetections(list, detections, { labels, kindAt, odds })
  const hasDesk = list.some((o) => o.kind === 'desk'),
    hasBed = list.some((o) => o.kind === 'bed'),
    hasCoffee = list.some((o) => o.kind === 'coffee'),
    bedArea = list.reduce((sum, o) => sum + (o.kind === 'bed' ? o.count : 0), 0),
    hasSofa = list.some((o) => o.kind === 'sofa')
  for (const o of list) {
    if (o.kind === 'stool' && hasBed) o.kind = 'bench'
    if ((o.kind === 'bench' || o.kind === 'stool') && hasDesk) o.kind = 'office'
    if (o.kind === 'table') o.kind = tableKind(o, { hasDesk, hasSofa, bedArea, hasCoffee })
    if (o.seen) o.kind = tableName(o.seen.scores, o.kind)
    if (o.kind === 'floor' && o.seen && isShort(o.seen, w, h)) o.kind = 'lamp'
    if (o.kind === 'chair' && hasDesk && !hasSofa) o.kind = 'office'
    if (o.kind === 'bed' && hasSofa && o.count < 400) o.kind = 'sofa'
    o.score = Math.sqrt(o.count) * (priorities[o.kind] || 1) * clamp(o.certainty, 1, 3)
  }
  const objects = []
  if (
    instances.length ||
    (wall + ceiling + floor) / A > 0.045 ||
    list.some((o) => ['sofa', 'desk', 'bed', 'table'].includes(o.kind) && o.count > 800)
  ) {
    for (const obj of list.sort((a, b) => b.score - a.score)) {
      // Drop unsure finds of a kind the detector knows well but did not see.
      if (detections.length && !obj.seen && obj.certainty < 1 && wellKnown.has(obj.kind)) continue
      const same = objects.filter((o) => o.kind === obj.kind)
      if (same.length >= (repeats[obj.kind] || 1) || same[0]?.count > 4 * obj.count) continue
      if (objects.some((o) => Math.hypot(o.ax - obj.ax, o.ay - obj.ay) < 0.085)) continue
      if (obj.kind === 'pillow' && objects.length >= 3 && !obj.seen?.added) continue
      obj.path = outline(obj.mask, w, h)
      delete obj.seen
      objects.push(obj)
      if (objects.length === autoTags) break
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
