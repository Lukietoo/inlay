// Geometry and compositing shared by the live canvas and the short film.
// All UI dimensions below are in CSS pixels. Device pixel ratio is set by the host.
const WHITE = '#fffdf9',
  INK = '#201f1c'
const limit = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n))
const mix = (a, b, p) => a + (b - a) * p
const ease = (t) => ((t = limit(t)), t * t * (3 - 2 * t))
const ramp = (n, a, b) => ease((n - a) / (b - a))
const rect = (x, y, w, h) => ({ x, y, w, h })
function path(c, pts, stroke, width = 1) {
  c.beginPath()
  c.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1])
  c.lineWidth = width
  c.strokeStyle = stroke
  c.stroke()
}
function round(c, x, y, w, h, r, fill, stroke = null, sw = 1) {
  c.beginPath()
  c.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2))
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = sw
    c.stroke()
  }
}
function circle(c, x, y, r, fill, stroke = null, sw = 1) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = sw
    c.stroke()
  }
}
function fade(c, x, y, X, Y, stops) {
  const g = c.createLinearGradient(x, y, X, Y)
  for (const [p, col] of stops) g.addColorStop(p, col)
  return g
}
function font(c, size, face = 'Sans') {
  c.font = (face === 'Bold' ? '700 ' : '400 ') + size + 'px Inlay' + face
}
function word(c, txt, x, y, size, face = 'Sans', color = WHITE, align = 'left', space = 0) {
  font(c, size, face)
  c.fillStyle = color
  c.textBaseline = 'alphabetic'
  if (!space) {
    c.textAlign = align
    c.fillText(txt, x, y)
    return
  }
  c.textAlign = 'left'
  if (align !== 'left') {
    const width = Array.from(txt).reduce((sum, ch) => sum + c.measureText(ch).width + space, 0) - space
    x -= align === 'center' ? width / 2 : width
  }
  for (const ch of txt) {
    c.fillText(ch, x, y)
    x += c.measureText(ch).width + space
  }
}
function alpha(c, n, draw) {
  if (n <= 0) return
  c.save()
  c.globalAlpha *= limit(n)
  draw()
  c.restore()
}
function brand(c, x, y, h, showName = true) {
  c.save()
  c.translate(x, y)
  c.scale(h / 32, h / 32)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  path(c, [1, 8.5, 15.5, 1, 30, 8.5, 15.5, 16, 1, 8.5, 1, 23.5, 15.5, 31, 30, 23.5, 30, 8.5], WHITE, 1.7)
  path(c, [1, 16, 15.5, 23.5, 30, 16], WHITE, 1.7)
  path(c, [15.5, 16, 15.5, 31], WHITE, 1.65)
  if (showName) word(c, 'Inlay', 40, 25.7, 28, 'Bold', WHITE, 'left', -1.25)
  c.restore()
}
function icon(c, name, x, y, size, col) {
  c.save()
  c.translate(x, y)
  c.scale(size / 24, size / 24)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const line = (pts) => path(c, pts, col, 1.75)
  if (name === 'prices')
    for (let i of [-9, 1.6]) for (let j of [-9, 1.6]) round(c, i, j, 7.4, 7.4, 1.5, null, col, 1.65)
  if (name === 'room') {
    c.strokeStyle = col
    c.lineWidth = 1.7
    c.stroke(
      new Path2D(
        'M-8 -1V-5Q-8 -8 -5 -8H5Q8 -8 8 -5V-1 M-6 3V1C-6 -2 -11 -2 -11 1V5Q-11 7 -9 7H9Q11 7 11 5V1C11 -2 6 -2 6 1V3Z M-8 7V9 M8 7V9',
      ),
    )
  }
  if (name === 'close') {
    line([-6, -6, 6, 6])
    line([6, -6, -6, 6])
  }
  if (name === 'prev') line([3, -6.8, -3.8, 0, 3, 6.8])
  if (name === 'next') line([-3, -6.8, 3.8, 0, -3, 6.8])
  if (name === 'lock') {
    round(c, -7, -1, 14, 10, 2.5, col)
    c.beginPath()
    c.arc(0, -3.5, 4.4, Math.PI, 0)
    c.lineTo(4.4, 0)
    c.moveTo(-4.4, -3.5)
    c.lineTo(-4.4, 0)
    c.strokeStyle = col
    c.lineWidth = 2.2
    c.stroke()
  }
  if (name === 'minus' || name === 'plus') line([-6, 0, 6, 0])
  if (name === 'plus') line([0, -6, 0, 6])
  c.restore()
}
// Project a rectangular lattice from a rear plane along rays from the vanishing point.
// Parallel depth slices are distributed at inverse distance. The foreground is masked
// before the trim and each individual furniture silhouette are redrawn.
function makeGrid(make, w, h, geometry) {
  const canvas = make(w, h),
    c = canvas.getContext('2d')
  const [left, top, right, bottom, vx, vy, cell] = geometry.plane
  const cols = Math.round((right - left) / cell),
    rows = Math.round((bottom - top) / cell)
  const X = (i) => mix(left, right, i / cols),
    Y = (i) => mix(top, bottom, i / rows)
  const faint = 'rgba(255,255,255,0.74)'
  c.lineJoin = 'round'
  c.lineCap = 'round'
  const fine = w > h ? 1.08 : 1.3
  for (let i = 0; i <= cols; i++) {
    let x = X(i)
    path(
      c,
      [vx + (x - vx) * 9, vy + (top - vy) * 9, x, top, x, bottom, vx + (x - vx) * 9, vy + (bottom - vy) * 9],
      faint,
      fine,
    )
  }
  for (let j = 0; j <= rows; j++) {
    let y = Y(j)
    path(
      c,
      [vx + (left - vx) * 9, vy + (y - vy) * 9, left, y, right, y, vx + (right - vx) * 9, vy + (y - vy) * 9],
      faint,
      fine,
    )
  }
  const step = cell / (w > h ? 1050 : 640)
  for (let z = step; z < 0.94; z += step) {
    const s = 1 / (1 - z),
      x = vx + (left - vx) * s,
      y = vy + (top - vy) * s
    c.strokeStyle = faint
    c.lineWidth = fine
    c.strokeRect(x, y, (right - left) * s, (bottom - top) * s)
  }
  for (let i = 0; i <= cols; i += 2)
    for (let j = 0; j <= rows; j += 2) {
      const x = X(i),
        y = Y(j)
      path(c, [x - 4, y, x + 4, y], 'white', 1.95)
      path(c, [x, y - 4, x, y + 4], 'white', 1.95)
    }
  c.strokeStyle = 'white'
  c.lineWidth = 2
  c.strokeRect(left, top, right - left, bottom - top)
  const outlines = geometry.silhouettes.map((d) => new Path2D(d))
  c.globalCompositeOperation = 'destination-out'
  c.fillStyle = 'white'
  // A textile on the floor retains a lighter version of the grid.
  if (outlines[5] && !geometry.personal) {
    c.globalAlpha = 0.36
    c.fill(outlines[5])
    c.globalAlpha = 1
  }
  for (const p of geometry.personal ? outlines : outlines.slice(0, 5)) c.fill(p)
  c.globalCompositeOperation = 'source-over'
  c.strokeStyle = 'rgba(255,255,255,.96)'
  c.lineWidth = 1.55
  for (const p of outlines) c.stroke(p)
  c.strokeStyle = 'rgba(255,255,255,.82)'
  c.lineWidth = 1.22
  c.stroke(new Path2D(geometry.details))
  return canvas
}
function frame(width, height, w, h, st = 0, sb = 0, personal = false) {
  const tall = personal ? width / height < 1.2 : w < h,
    mini = height < 505,
    phone = width < 680 && tall
  const sx = width / w,
    sy = height / h
  // Keep side furniture visible on tablets. Any letterbox is placed within the edge shadows.
  const scale = personal
    ? Math.min(sx, sy)
    : tall
      ? Math.min(Math.max(sx, sy), sx * 1.295)
      : Math.min(Math.max(sx, sy), sx * 1.294)
  const dw = w * scale,
    dh = h * scale
  const x = (width - dw) * (tall ? 0.463 : 0.449)
  const y = (height - dh) * (tall ? 0.523 : 0.54)
  const margin = mini ? 18 : phone ? 22 : limit(width * 0.037, 30, 80)
  const top = st + (mini ? 12 : phone ? 20 : limit(height * 0.047, 24, 57))
  const bottom = height - sb - (mini ? 15 : phone ? 25 : limit(height * 0.061, 28, 74))
  return { personal, x, y, dw, dh, w, h, tall, mini, phone, margin, top, bottom, scale, W: width, H: height }
}
function photo(c, image, F) {
  const { x, y, dw, dh, W, H } = F
  c.fillStyle = '#1b1510'
  c.fillRect(0, 0, W, H)
  if (F.ambient && (x > 1 || y > 1)) alpha(c, 0.38, () => c.drawImage(F.ambient, 0, 0, W, H))
  c.drawImage(image, x, y, dw, dh)
  // Continue the upper and lower shadows on almost square windows.
  if (y > 0 && !F.personal) {
    c.fillStyle = fade(c, 0, y, 0, y + H * 0.16, [
      [0, '#1b1510'],
      [1, 'rgba(27,21,16,0)'],
    ])
    c.fillRect(0, y - 0.5, W, H * 0.16 + 1)
    c.fillStyle = fade(c, 0, y + dh - H * 0.16, 0, y + dh, [
      [0, 'rgba(27,21,16,0)'],
      [1, '#1b1510'],
    ])
    c.fillRect(0, y + dh - H * 0.16, W, H * 0.16 + 1)
  }
}
// The reveal has a bright advancing line, a high-contrast wake and a quiet resting grid.
function sweep(c, grid, F, p) {
  if (p <= 0) return
  const { x, y, dw, dh, W, H } = F,
    edge = mix(-0.05, 1.43, p) * W
  c.save()
  c.beginPath()
  c.rect(0, 0, edge, H)
  c.clip()
  c.fillStyle = 'rgba(14,21,25,.255)'
  c.fillRect(0, 0, W, H)
  const draw = () => c.drawImage(grid, x, y, dw, dh)
  alpha(c, 0.34, draw)
  if (p < 0.995) {
    const fadeLength = W * 0.35
    const n = 15
    for (let i = 0; i < n; i++) {
      const right = edge - (i * fadeLength) / n
      if (right <= 0 || right - fadeLength / n >= W) continue
      alpha(c, 0.96 * (1 - i / n) ** 2, () => {
        c.beginPath()
        c.rect(right - fadeLength / n, 0, fadeLength / n, H)
        c.clip()
        draw()
      })
    }
    c.fillStyle = fade(c, edge - fadeLength * 0.6, 0, edge, 0, [
      [0, 'rgba(218,238,250,0)'],
      [0.93, 'rgba(218,238,250,.13)'],
      [1, 'rgba(240,249,255,.31)'],
    ])
    c.fillRect(edge - fadeLength * 0.6, 0, fadeLength * 0.6, H)
    c.shadowColor = '#fff'
    c.shadowBlur = 16
    path(c, [edge - 1, 0, edge - 1, H], 'rgba(255,255,255,.94)', 2)
  }
  c.restore()
}
function shade(c, F) {
  const { W, H, phone } = F
  c.fillStyle = fade(c, 0, 0, 0, H, [
    [0, 'rgba(12,9,6,.49)'],
    [0.185, 'rgba(12,9,6,.02)'],
    [0.56, 'rgba(12,9,6,0)'],
    [0.74, 'rgba(12,9,6,.055)'],
    [0.88, 'rgba(12,9,6,.42)'],
    [1, 'rgba(12,9,6,.74)'],
  ])
  c.fillRect(0, 0, W, H)
}
function interfaceLayer(c, F, room, s, buttons) {
  const { margin: m, W, H, top, bottom, tall, phone, mini } = F
  const compact = mini || phone
  const d = mini ? 34 : phone ? 37 : 44
  const mid = top + d / 2
  const glyph = mini ? 25 : phone ? 28 : 33
  brand(c, m, mid - glyph / 2, glyph, W >= 445 || !!s.preview)
  if (s.preview) {
    word(c, 'Budget preview', W - m, mid + 5, 16, 'Bold', WHITE, 'right')
    return
  }
  const right = W - m,
    navgap = compact ? 8 : 10
  const navLeft = right - d * 2 - navgap
  const line = mini ? 33 : phone ? 29 : 57
  const X = navLeft - (compact ? 17 : 27)
  const type = compact ? 13 : 14
  if (W > 575) {
    word(c, String(s.room + 1).padStart(2, '0'), X - line - 41, mid + 5, type, 'Bold', WHITE, 'right')
    word(c, String(rooms.length).padStart(2, '0'), X, mid + 5, type, 'Sans', 'rgba(255,255,255,.82)', 'right')
    path(c, [X - line - 31, mid, X - 31, mid], 'rgba(255,255,255,.45)', 1)
    path(c, [X - line - 31, mid, X - line - 31 + (line * (s.room + 1)) / rooms.length, mid], WHITE, 1.8)
  }
  ;['prev', 'next'].forEach((id, i) => {
    const x = navLeft + (d + navgap) * i,
      y = mid - d / 2,
      hot = s.hover === id
    circle(c, x + d / 2, mid, d / 2, hot ? WHITE : 'rgba(20,19,15,.23)', 'rgba(255,255,255,.62)', 1)
    icon(c, id, x + d / 2, mid, compact ? 18 : 20, hot ? INK : WHITE)
    buttons.push({
      id,
      label: i ? 'Next room' : 'Previous room',
      ...rect(x - (44 - d) / 2, mid - 22, Math.max(44, d), Math.max(44, d)),
    })
  })
  // Keep the toggle within thumb reach. On phones the heading sits above the control.
  const barH = mini ? 45 : phone ? 53 : 58,
    unit = mini ? 91 : phone ? 105 : 116
  const cx = W / 2,
    cy = bottom - barH / 2
  const labelTop = phone ? bottom - barH - 25 : bottom
  const cost = ramp(s.p, 0.18, 0.93)
  const heading = mini
    ? limit(W * 0.039, 23, 35)
    : phone
      ? limit(W * 0.097, 30, 47)
      : limit(W * 0.045, 37, 76)
  const eyebrow = mini ? 10 : phone ? 11 : 12.5
  const tiny = phone && W < 500
  function caption(txt, x, y, align = 'left') {
    word(c, txt, x, y, eyebrow, 'Bold', 'rgba(255,255,255,.9)', align, mini ? 1.6 : 2.05)
  }
  // The title yields space to the total on phones.
  alpha(c, tiny ? 1 - cost : 1, () => {
    let y = labelTop
    const titleRoom = Math.min(heading, (W / 2 - unit - m - 25) / (room.title.length * 0.51))
    const maxTitle = phone ? heading : Math.max(22, titleRoom)
    const ey = y - maxTitle - 3
    path(c, [m, ey - 4, m + (mini ? 19 : 30), ey - 4], WHITE, 1.15)
    caption(room.type.toUpperCase(), m + (mini ? 28 : 43), ey)
    word(c, room.title, m - 2, y - 1, maxTitle, 'Serif', WHITE, 'left', -maxTitle * 0.04)
  })
  alpha(c, cost, () => {
    const count = room.items.filter((item, i) => item[1] != null && !(s.excluded & (1 << i))).length
    const shown = s.total === undefined ? estimate(s.room, s.excluded) : s.total
    if (tiny) {
      caption(room.personal ? 'SIMILAR ITEMS' : 'EST. TOTAL', m, labelTop - 21)
      word(c, count + (count === 1 ? ' piece' : ' pieces') + ' in USD', m, labelTop, 14, 'Sans', WHITE)
      word(c, dollars(shown), right, labelTop, limit(W * 0.091, 26, 45), 'Sans', WHITE, 'right', -1.2)
    } else {
      const amount = mini ? Math.min(25, W * 0.038) : limit(W * 0.033, 28, 59)
      caption(
        mini ? 'EST. TOTAL' : 'EST. TOTAL  /  ' + count + (count === 1 ? ' PIECE' : ' PIECES'),
        right,
        labelTop - amount - 6,
        'right',
      )
      word(c, dollars(shown), right, labelTop - 1, amount, 'Sans', WHITE, 'right', -amount * 0.042)
    }
  })
  const bw = unit * 2 + 10,
    x = cx - bw / 2,
    y = cy - barH / 2
  c.save()
  c.shadowColor = 'rgba(0,0,0,.22)'
  c.shadowBlur = 16
  c.shadowOffsetY = 4
  round(c, x, y, bw, barH, barH / 2, 'rgba(27,26,24,.79)', 'rgba(255,255,255,.43)', 1)
  c.restore()
  const thumb = s.thumb === undefined ? ramp(s.p, 0, 0.35) : s.thumb
  round(c, x + 5 + thumb * unit, y + 5, unit, barH - 10, barH / 2, WHITE)
  for (const [i, id] of ['room', 'prices'].entries()) {
    const bX = x + 5 + i * unit
    const active = i === (thumb >= 0.5 ? 1 : 0)
    const col = active ? INK : WHITE
    if (s.hover === id && !active) round(c, bX, y + 5, unit, barH - 10, barH / 2, 'rgba(255,255,255,.105)')
    const center = bX + unit / 2
    icon(c, id, center - (mini ? 22 : 26), cy, mini ? 16 : 19, col)
    word(
      c,
      i ? 'Prices' : 'Room',
      center + (mini ? 11 : 13),
      cy + (mini ? 4.6 : 5.3),
      mini ? 14 : 15,
      'Bold',
      col,
      'center',
      -0.25,
    )
    buttons.push({
      id,
      label: i ? 'Prices' : 'Room',
      pressed: s.priceMode === !!i,
      ...rect(bX, y, unit, barH),
    })
  }
}
function thumbnail(c, sheet, index, x, y, size) {
  c.save()
  round(c, x, y, size, size, Math.min(size * 0.15, 8), 'white')
  c.clip()
  c.drawImage(sheet, (index % 16) * 128, Math.floor(index / 16) * 128, 128, 128, x, y, size, size)
  c.restore()
}
function getTags(c, F, room, G, s) {
  const { W, H, margin, top, bottom, scale, phone, tall, mini } = F
  const small = phone || mini || W < 900
  const h = s.scanOnly ? 48 : small ? 46 : W < 1120 ? 52 : 59
  const nameSize = s.scanOnly ? (W < 360 ? 13 : 14) : small ? 12 : W < 1120 ? 13 : 14
  const amount = small ? 16 : W < 1120 ? 18 : 20
  const pad = s.scanOnly && W < 360 ? 7 : small ? 10 : 15
  const upper = top + (s.scanOnly ? 49 : mini ? 39 : phone ? 49 : 61) + h / 2
  const lower = s.scanOnly
    ? bottom - (mini ? 56 : 82) - h / 2
    : s.preview
      ? Math.max(upper, s.panelTop - 13 - h / 2)
      : bottom - (phone ? 133 : mini ? 48 : 74) - h / 2
  const labels = G.points.map(([ax, ay, bx, by], i) => {
    const x = ax * scale + F.x,
      y = ay * scale + F.y
    font(c, nameSize)
    const labelWidth = c.measureText(room.items[i][0]).width
    font(c, amount, 'Bold')
    const offer = s.preview?.[i]
    const price = offer ? offer.price / 100 : room.items[i][1]
    const locked = !s.scanOnly && room.items[i].locked && room.items[i].offer
    const thumb = Number.isInteger(offer?.tile) && s.atlas && W >= 370 && !mini ? h - 12 : 0
    const w =
      Math.ceil(Math.max(labelWidth + (locked ? nameSize + 5 : 0), c.measureText(dollars(price)).width, small ? 53 : 73)) + pad * 2 + thumb
    const tx = limit(F.personal ? bx * W : tall ? bx * W : bx * scale + F.x, w / 2 + 10, W - w / 2 - 10)
    const ty = limit(
      F.personal ? mix(upper, lower, by) : tall ? mix(upper, lower, by) : by * scale + F.y,
      upper,
      lower,
    )
    return { x, y, tx, ty, w, h, nameSize, amount, pad, active: true, price, offer, thumb, locked, labelWidth }
  })
  if (s.scanOnly) return scanTagPositions(labels, F, upper, lower)
  // Separate neighboring annotations after changes in screen width or text metrics.
  for (let repeat = 0; repeat < 12; repeat++) {
    labels.forEach((b, i) =>
      labels.slice(0, i).forEach((a) => {
        const dx = (a.w + b.w) / 2 + 6 - Math.abs(a.tx - b.tx)
        const dy = h + 7 - Math.abs(a.ty - b.ty)
        if (dx <= 0 || dy <= 0) return
        if (dx < dy) {
          const dir = a.tx < b.tx ? 1 : -1
          a.tx = limit(a.tx - dx * 0.53 * dir, a.w / 2 + 6, W - a.w / 2 - 6)
          b.tx = limit(b.tx + dx * 0.53 * dir, b.w / 2 + 6, W - b.w / 2 - 6)
        } else {
          const dir = a.ty < b.ty ? 1 : -1
          a.ty = limit(a.ty - dy * 0.54 * dir, upper - 4, lower + 5)
          b.ty = limit(b.ty + dy * 0.54 * dir, upper - 4, lower + 5)
        }
      }),
    )
  }
  // Pushing neighbors apart settles a few tags. A full room can still leave some
  // stacked, so give each one the closest free position instead.
  const overlaps = labels.some((b, i) => labels.slice(0, i).some((a) => tagsTouch(a, b, 0)))
  if (overlaps && !placeNearest(labels, W, upper, lower)) fillSlots(labels, W, 10, upper, lower)
  return labels
}
function tagsTouch(a, b, gap) {
  return (
    Math.abs(a.tx - b.tx) < (a.w + b.w) / 2 + gap - 0.01 && Math.abs(a.ty - b.ty) < (a.h + b.h) / 2 + gap - 0.01
  )
}
// The closest free spot is level with the preferred position or against the edge
// of a tag that is already placed, so only those coordinates need checking.
function placeNearest(labels, W, upper, lower) {
  const gap = 7,
    placed = []
  for (const l of [...labels].sort((a, b) => a.ty - b.ty || a.tx - b.tx)) {
    const xs = [l.tx],
      ys = [l.ty]
    for (const p of placed) {
      const dx = (p.w + l.w) / 2 + gap,
        dy = (p.h + l.h) / 2 + gap
      xs.push(p.tx - dx, p.tx + dx)
      ys.push(p.ty - dy, p.ty + dy)
    }
    let best = null
    for (const x of xs) {
      if (x < l.w / 2 + 10 || x > W - l.w / 2 - 10) continue
      for (const y of ys) {
        if (y < upper || y > lower) continue
        const cost = Math.hypot(x - l.tx, y - l.ty)
        if (best && cost >= best.cost) continue
        if (placed.some((p) => tagsTouch(p, { ...l, tx: x, ty: y }, gap))) continue
        best = { x, y, cost }
      }
    }
    if (!best) return false
    placed.push({ ...l, tx: best.x, ty: best.y, label: l })
  }
  for (const { label, tx, ty } of placed) Object.assign(label, { tx, ty })
  return true
}
// A camera frame can contain several pieces in the same corner. Allocate
// distinct touch targets and keep the original anchor on each object.
function scanTagPositions(labels, F, upper, lower) {
  if (!labels.length) return labels
  const { W } = F,
    side = F.inset || 10
  const gap = 6,
    height = labels[0].h
  const width = Math.max(...labels.map((l) => l.w))
  const maxColumns = Math.max(1, Math.floor((W - 2 * side + gap) / (width + gap)))
  // For landscape photos on a tall phone, place the chips above and below
  // the actual image. Preserve left-to-right order to avoid crossing lines.
  const middle = Math.ceil(labels.length / 2)
  const first = F.y - height / 2 - 20,
    last = F.y + F.dh + height / 2 + 20
  const availableRows = Math.ceil(middle / maxColumns)
  const needed = (availableRows - 1) * (height + gap)
  if (first - needed >= upper && last + needed <= lower) {
    const sorted = [...labels].sort((a, b) => a.y - b.y)
    for (const [i, row] of [sorted.slice(0, middle), sorted.slice(middle)].entries()) {
      row.sort((a, b) => a.x - b.x)
      row.forEach((l, k) => {
        const column = Math.floor((k * maxColumns) / row.length)
        const line = row.length <= maxColumns ? 0 : k - Math.ceil((column * row.length) / maxColumns)
        const spread = row.length <= maxColumns ? (k + 0.5) / row.length : (column + 0.5) / maxColumns
        l.tx = side + (W - side * 2) * spread
        l.ty = i === 0 ? first - line * (height + gap) : last + line * (height + gap)
      })
    }
    return labels
  }
  return fillSlots(labels, W, side, upper, lower)
}
// Share an even grid of equal touch targets, each going to a nearby object.
function fillSlots(labels, W, side, upper, lower) {
  const gap = 6,
    height = labels[0].h
  const width = Math.max(...labels.map((l) => l.w))
  const maxColumns = Math.max(1, Math.floor((W - 2 * side + gap) / (width + gap)))
  const maxRows = Math.max(1, Math.floor((lower - upper) / (height + gap)) + 1)
  const cols = Math.min(9, maxColumns)
  const rows = Math.max(Math.ceil(labels.length / cols), Math.min(9, maxRows))
  const slots = []
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = mix(side + width / 2, W - side - width / 2, cols === 1 ? 0.5 : i / (cols - 1))
      const y = mix(upper, lower, rows === 1 ? 0.5 : j / (rows - 1))
      const overlap = labels.filter(
        (l) => Math.abs(l.x - x) < width / 2 + 9 && Math.abs(l.y - y) < height / 2 + 9,
      ).length
      slots.push({ x, y, penalty: overlap * 130 })
    }
  }
  for (const label of [...labels].sort((a, b) => a.y - b.y)) {
    const cost = ({ x, y, penalty }) => Math.hypot(label.x - x, label.y - y) + penalty
    slots.sort((a, b) => cost(a) - cost(b))
    const slot = slots.shift()
    label.tx = slot.x
    label.ty = slot.y
  }
  return labels
}
function plotLeader(c, L, opacity, growth, hot) {
  const { x, y, tx, ty, w, h } = L
  const u = tx - x,
    v = ty - y
  const side = Math.abs(u) / (Math.abs(v) + 0.0001) > w / h
  const sign = (side ? u : v) > 0 ? 1 : -1
  const rx = side ? tx - (sign * w) / 2 : tx,
    ry = side ? ty : ty - (sign * h) / 2
  const span = Math.min(
    side ? Math.abs(x - rx) : Math.abs(y - ry),
    side ? Math.abs(y - ry) : Math.abs(x - rx),
  )
  const elbowX = side ? x + Math.sign(rx - x) * span : rx,
    elbowY = side ? ry : y + Math.sign(ry - y) * span
  const a = Math.hypot(x - elbowX, y - elbowY),
    b = Math.hypot(elbowX - rx, elbowY - ry)
  const portion = (a + b) * growth
  const t1 = limit(portion / (a || 0.001)),
    t2 = limit((portion - a) / (b || 0.001))
  const pts = [x, y, mix(x, elbowX, t1), mix(y, elbowY, t1)]
  if (portion > a) pts.push(mix(elbowX, rx, t2), mix(elbowY, ry, t2))
  alpha(c, opacity, () => {
    c.lineCap = 'round'
    c.lineJoin = 'round'
    path(c, pts, 'rgba(17,16,16,.22)', 2.5)
    path(c, pts, WHITE, hot ? 1.7 : 1.15)
    const r = (hot ? 11 : 8.3) * ramp(growth, 0, 0.3)
    circle(c, x, y, r, 'rgba(35,33,27,.36)', WHITE, 1.1)
    circle(c, x, y, r * 0.45, WHITE)
  })
}
function drawTags(c, F, room, G, s, buttons) {
  if (s.p <= 0.02) return
  const labels = getTags(c, F, room, G, s)
  labels.forEach((L, i) => {
    const entry = limit((L.x / F.W) * 0.62 + 0.055, 0.055, 0.69)
    L.opacity = ramp(s.p, entry, entry + 0.09)
    L.growth = ramp(s.p, entry, entry + 0.17)
    L.show = ramp(s.p, entry + 0.09, entry + 0.22)
    L.hot = !s.preview && (s.hover === 'tag' + i || s.hover === 'hot' + i || s.selected === i)
    L.included = !(s.excluded & (1 << i))
    L.visibility = (L.included || L.hot ? 1 : 0.68) * (s.selected === i ? 1 : 1 - (s.detail || 0))
    L.ty -= L.hot ? 2 : 0
    if (L.growth > 0) plotLeader(c, L, L.visibility * L.opacity, L.growth, L.hot)
    if (!s.preview && L.show > 0.75)
      buttons.push({
        id: 'hot' + i,
        label: room.items[i][0],
        hidden: true,
        ...rect(L.x - 19, L.y - 19, 38, 38),
      })
  })
  labels.forEach((L, i) => {
    const { tx, ty, h, w, nameSize, amount } = L
    const pad = L.pad + L.thumb
    const bx = tx - w / 2,
      by = ty - h / 2 + 5 * (1 - L.show),
      item = room.items[i]
    if (!s.preview && L.show > 0.75)
      buttons.push({
        id: 'tag' + i,
        label: item[0] + ', ' + dollars(item[1]) + (L.included ? ', in estimate' : ', excluded') + (L.locked ? ', locked' : ''),
        ...rect(bx, by, w, h),
      })
    alpha(c, L.visibility * L.show, () => {
      const r = h * 0.2
      c.save()
      c.shadowColor = 'rgba(0,0,0,.18)'
      c.shadowBlur = 16
      c.shadowOffsetY = 5
      round(
        c,
        bx,
        by,
        w,
        h,
        r,
        L.hot ? WHITE : 'rgba(23,22,21,.80)',
        L.hot ? '#fff' : 'rgba(255,255,255,.44)',
        0.9,
      )
      c.restore()
      word(c, item[0], bx + pad, by + h * 0.386, nameSize, 'Sans', L.hot ? '#5f574d' : '#f3f0ea')
      if (L.locked)
        icon(
          c,
          'lock',
          bx + pad + L.labelWidth + 5 + nameSize / 2,
          by + h * 0.386 - nameSize * 0.38,
          nameSize * 1.15,
          L.hot ? INK : WHITE,
        )
      if (L.thumb) thumbnail(c, s.atlas, L.offer.tile, bx + 6, by + 6, L.thumb)
      const value = dollars(L.price)
      word(c, value, bx + pad, by + h * 0.806, amount, 'Bold', L.hot ? INK : WHITE, 'left', -0.38)
      if (!L.included)
        path(
          c,
          [bx + pad - 2, by + h * 0.682, bx + pad + c.measureText(value).width + 1, by + h * 0.682],
          L.hot ? INK : WHITE,
          1.6,
        )
    })
  })
}
// Paint one complete room. Return hit targets so the DOM and recorded demo use
// exactly the same positions as the rendered annotations.
function paint(c, W, H, image, grid, s, st = 0, sb = 0) {
  const F = frame(W, H, image.width, image.height, st, sb, rooms[s.room].personal)
  if (s.scanOnly) {
    F.inset = s.inset
    F.ambient = s.ambient
  }
  const room = rooms[s.room],
    G = room[F.tall ? 'tall' : 'wide']
  const buttons = []
  c.save()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  photo(c, image, F)
  sweep(c, grid, F, s.p)
  if (s.detail) {
    alpha(c, s.detail, () => {
      c.fillStyle = 'rgba(11,11,10,.29)'
      c.fillRect(0, 0, W, H)
      const d = G.silhouettes[s.selected]
      c.save()
      c.translate(F.x, F.y)
      c.scale(F.scale, F.scale)
      const mask = new Path2D(d)
      c.save()
      c.clip(mask)
      c.drawImage(image, 0, 0)
      c.restore()
      c.strokeStyle = 'rgba(255,255,255,.93)'
      c.lineWidth = 1.5 / F.scale
      c.stroke(mask)
      c.restore()
    })
  }
  shade(c, F)
  drawTags(c, F, room, G, s, buttons)
  if (!s.scanOnly) interfaceLayer(c, F, room, s, buttons)
  c.restore()
  return buttons
}
