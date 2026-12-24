// Geometry, motion gating and stream lifetime are independent of the DOM.
export function framing(width, height, viewWidth, viewHeight, contain = false) {
  if (![width, height, viewWidth, viewHeight].every((n) => Number.isFinite(n) && n > 0)) return null
  const scale = (contain ? Math.min : Math.max)(viewWidth / width, viewHeight / height)
  const sw = Math.min(width, viewWidth / scale),
    sh = Math.min(height, viewHeight / scale)
  const w = sw * scale,
    h = sh * scale
  return {
    sx: (width - sw) / 2,
    sy: (height - sh) / 2,
    sw,
    sh,
    left: (viewWidth - w) / 2,
    top: (viewHeight - h) / 2,
    w,
    h,
  }
}

export function stopTracks(stream) {
  for (const track of stream?.getTracks() || []) track.stop()
}

// Permission prompts can outlive the UI that requested them.
export async function acquireCamera(devices, current) {
  if (!devices?.getUserMedia) throw new DOMException('Camera unavailable', 'NotSupportedError')
  const stream = await devices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  })
  if (!current()) {
    stopTracks(stream)
    return null
  }
  return stream
}

export function cameraHint(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access is off. Allow it for this site in your browser, or choose a photo.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera found. Choose a photo or try the sample scan.'
    case 'NotReadableError':
    case 'AbortError':
      return 'The camera is busy. Close other camera apps and try again, or use a photo.'
    case 'NotSupportedError':
      return 'Live scanning needs a secure browser with camera access. Open the site directly in Safari or Chrome, or use a photo.'
    default:
      return 'The camera could not start. Try again or choose a photo.'
  }
}

// Tiny luma samples avoid reading the video at full size on every animation frame.
// Check local as well as average changes to catch an object entering the frame.
export function luma(rgba) {
  const g = new Uint8Array(rgba.length / 4)
  for (let i = 0; i < g.length; i++) {
    const j = i * 4
    g[i] = (rgba[j] + 2 * rgba[j + 1] + rgba[j + 2]) >> 2
  }
  return g
}
export function moved(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return true
  let diff = 0,
    changed = 0
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i])
    diff += d
    if (d > 32) changed++
  }
  return diff > 12 * a.length || changed > 0.11 * a.length
}

// Place chips next to a detection without covering the controls or earlier chips.
// A crowded view falls back to an even grid, with smaller chips when space is short.
export function positionTags(objects, frame, area) {
  const small = area.width < 460
  const regular = { w: small ? 112 : 135, h: small ? 48 : 52 }
  if (area.bottom - area.top < 40 || area.width < regular.w + 20) return []
  const beside = placeBeside(objects, frame, area, regular)
  if (beside.length === objects.length) return beside
  let best = beside
  for (const size of [regular, { w: 112, h: 48 }, { w: 104, h: 40, compact: true }]) {
    const grid = placeOnGrid(objects, frame, area, size)
    if (grid.length > best.length) best = grid
    if (best.length === objects.length) break
  }
  return best
}

const between = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
function chip(o, index, frame, { w, h, compact = false }, left, top) {
  const x = frame.left + o.ax * frame.w,
    y = frame.top + o.ay * frame.h
  return { index, x, y, left, top, w, h, compact, cx: between(x, left, left + w), cy: between(y, top, top + h) }
}

function placeBeside(objects, frame, area, size) {
  const { w, h } = size
  const boxes = [],
    gap = 7
  if (area.bottom - area.top < h) return boxes
  for (const [index, o] of objects.entries()) {
    const x = frame.left + o.ax * frame.w,
      y = frame.top + o.ay * frame.h
    const side = x < area.width / 2 ? 1 : -1
    const choices = []
    for (const dx of [side, -side, 0]) {
      for (const dy of [0, -1, 1, -2, 2, -3, 3]) {
        const left = between(x + (dx === 1 ? 17 : dx === -1 ? -w - 17 : -w / 2), 10, area.width - w - 10)
        const top = between(y - h / 2 + dy * (h + gap), area.top, area.bottom - h)
        if (boxes.some((b) => Math.abs(left - b.left) < w + gap && Math.abs(top - b.top) < h + gap)) continue
        const box = chip(o, index, frame, size, left, top)
        const cost = Math.abs(Math.hypot(box.cx - x, box.cy - y) - 18) + Math.abs(dy) * 3
        choices.push({ ...box, cost })
      }
    }
    choices.sort((a, b) => a.cost - b.cost)
    if (choices.length) boxes.push(choices[0])
  }
  return boxes
}

function placeOnGrid(objects, frame, area, size) {
  const { w, h } = size,
    gap = 6,
    height = area.bottom - area.top
  const cols = Math.floor((area.width - 20 + gap) / (w + gap)),
    rows = Math.floor((height + gap) / (h + gap))
  const slots = []
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++)
      slots.push({
        left: 10 + (cols === 1 ? 0.5 : i / (cols - 1)) * (area.width - 20 - w),
        top: area.top + (rows === 1 ? 0.5 : j / (rows - 1)) * (height - h),
      })
  const boxes = []
  const order = [...objects.entries()].slice(0, slots.length).sort(([, a], [, b]) => a.ay - b.ay)
  for (const [index, o] of order) {
    const x = frame.left + o.ax * frame.w,
      y = frame.top + o.ay * frame.h
    const cost = (s) => Math.hypot(s.left + w / 2 - x, s.top + h / 2 - y)
    const slot = slots.reduce((a, b) => (cost(b) < cost(a) ? b : a))
    slots.splice(slots.indexOf(slot), 1)
    boxes.push(chip(o, index, frame, size, slot.left, slot.top))
  }
  return boxes
}
