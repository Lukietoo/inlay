import { names, sceneTypes, createCatalog, marketURL } from './market.mjs'
import { tone } from './features.mjs'
import { maxTags } from './limits.mjs'
import { personalRoom, manualPiece, rebuild } from './photo.mjs'
import { studyFeature } from './optimizer.mjs'
import { createPlanner } from './planner.mjs'
import { createScanner } from './scanner.mjs'
import { createList } from './list.mjs'
import { listFromHash, refreshRoomPrices } from './shopping.mjs'
import { useScanner, setupMobile, resultSummary } from './mobile.mjs'
const scanOnly = useScanner({
  search: location.search,
  width: innerWidth,
  height: innerHeight,
  touch: matchMedia('(pointer: coarse)').matches,
})
const el = (id) => document.getElementById(id)
const picker = el('picker'),
  kinds = el('kinds'),
  pin = el('pin')
let lastRequest = 0,
  photoJob = 0,
  noticeTimer,
  placing = false,
  editing = -1,
  pendingPoint,
  book,
  engine,
  workerTask = 0
const tasks = new Map()
rooms.forEach((r, i) =>
  r.items.forEach((p, j) => {
    p.kind = sceneTypes[i][j]
  }),
)
function catalog() {
  if (!book) {
    if (!atlas.getAttribute('src')) atlas.src = 'previews.webp'
    book = Promise.all(
      (scanOnly ? ['catalog.json'] : ['catalog.json', 'studies.json']).map(async (path) => {
        const res = await fetch(path)
        if (!res.ok) throw Error()
        return res.json()
      }),
    )
      .then(([data, studies = []]) => {
        studies.forEach((row, i) => row.forEach((v, k) => (rooms[i].items[k].feature = studyFeature(v))))
        return createCatalog(data)
      })
      .catch((e) => {
        book = null
        throw e
      })
  }
  return book
}
function notify(txt, duration = 3500) {
  clearTimeout(noticeTimer)
  el('notice').textContent = txt
  el('notice').hidden = !txt
  if (duration) noticeTimer = setTimeout(() => (el('notice').hidden = true), duration)
}
function stopEngine() {
  engine?.terminate()
  engine = null
  for (const pending of tasks.values()) {
    clearTimeout(pending.timer)
    pending.reject(Error('Cancelled'))
  }
  tasks.clear()
}
function vision(task, pixels, w, h, progress) {
  return new Promise((resolve, reject) => {
    if (!engine) {
      engine = new Worker('vision-worker.mjs', { type: 'module' })
      engine.onmessage = ({ data }) => {
        const t = tasks.get(data.id)
        if (!t) return
        if (data.progress) {
          t.progress?.(data.progress)
          return
        }
        tasks.delete(data.id)
        clearTimeout(t.timer)
        if (data.error) t.reject(Error(data.error))
        else t.resolve(data.result)
      }
      engine.onerror = stopEngine
    }
    const id = ++workerTask
    tasks.set(id, { resolve, reject, progress, timer: setTimeout(stopEngine, 90000) })
    engine.postMessage({ task, id, w, h, pixels }, [pixels.buffer])
  })
}
const screenEl = document.getElementById('screen'),
  ctx = screenEl.getContext('2d', { alpha: false })
const stage = document.getElementById('studio'),
  controls = document.getElementById('buttons')
const dialog = document.getElementById('inspection'),
  reader = document.getElementById('updates')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const cache = new Map()
const masks = [0, 0, 0, 0]
let W,
  H,
  D,
  st = 0,
  sb = 0,
  active,
  targets = [],
  raf = 0,
  loadSerial = 0,
  requested = 0
let overlay,
  opener,
  afterPaint,
  signature = '',
  modal = false,
  nowReady = false
let state = {
  scanOnly,
  room: 0,
  priceMode: false,
  p: 0,
  thumb: 0,
  excluded: 0,
  total: estimate(0, 0),
  selected: -1,
  detail: 0,
  hover: null,
}
let anim = {}
const atlas = new Image()
atlas.onload = () => {
  state.atlas = atlas
  later()
}
if (!scanOnly) atlas.src = 'previews.webp'
let restorePrices = false
const planner = createPlanner({
  async prepare(room, mask) {
    const data = await catalog()
    if (room !== rooms[state.room]) throw Error()
    await Promise.all(room.items.map((item, i) => (mask & (1 << i) ? null : getFeature(item, i))))
    return data
  },
  preview(offers) {
    state.preview = offers
    later()
  },
  finish(session) {
    state.preview = null
    if (session && session.room === rooms[state.room] && session.mask === state.excluded) {
      session.frontier.indices.forEach((index, k) => {
        const item = session.items[index]
        item.offer = session.plan.picks[k]
        item[1] = item.offer.price / 100
      })
      reprice()
      notify(dollars(session.plan.total / 100) + ' total · Tap furniture to compare')
    } else mode(restorePrices)
    later()
    el('budget').focus({ preventScroll: true })
  },
})
el('budget').onclick = () => {
  if (scanOnly || !nowReady || modal || planner.active || requested !== state.room) return
  cancelPin()
  restorePrices = state.priceMode
  mode(true)
  planner.open(rooms[state.room], state.excluded)
}
// Quantities the shopper changed in each room's list, kept until the page closes.
const quantities = new WeakMap()
const shopping = createList({
  catalog,
  async thumbnail(cv, tile) {
    await atlas.decode().catch(() => {})
    if (atlas.naturalWidth) thumbnail(cv.getContext('2d'), atlas, tile, 0, 0, 128)
  },
  // Keep the room total in step with prices the list has just checked.
  refreshed(data) {
    if (refreshRoomPrices(rooms[state.room].items, data)) reprice()
  },
  closed(shared) {
    if (shared) history.replaceState(null, '', location.pathname + location.search)
    else el(scanOnly ? 'scan-list' : 'shopping').focus({ preventScroll: true })
  },
})
async function openList() {
  if (!nowReady || modal || placing || planner.active || shopping.active || requested !== state.room) return
  const room = rooms[state.room]
  try {
    const data = await catalog()
    if (room !== rooms[state.room] || modal || planner.active || shopping.active) return
    if (!quantities.has(room)) quantities.set(room, new Map())
    await shopping.openRoom(room, state.excluded, quantities.get(room), data)
  } catch {
    notify('Could not load the shopping list. Try again.')
  }
}
el('shopping').onclick = openList
el('scan-list').onclick = openList
function openSharedList() {
  const code = listFromHash(location.hash)
  if (code === null) return
  scanner.stop()
  shopping.openShared(code)
}
window.addEventListener('hashchange', openSharedList)
function canvas(w, h) {
  const a = document.createElement('canvas')
  a.width = w
  a.height = h
  return a
}
function getAsset(i, tall) {
  if (i === 3) return Promise.resolve(rooms[i].asset)
  const room = rooms[i],
    file = room.file + (tall ? '-tall' : '')
  if (!cache.has(file)) {
    const img = new Image()
    img.decoding = 'async'
    const pending = new Promise((resolve, reject) => {
      img.onload = () => resolve({ img, geometry: room[tall ? 'tall' : 'wide'] })
      img.onerror = () => {
        cache.delete(file)
        reject(new Error('Room image unavailable'))
      }
      img.src = 'rooms/' + file + '.png'
    })
    cache.set(file, pending)
  }
  return cache.get(file)
}
function later() {
  if (!raf) raf = requestAnimationFrame(update)
}
function tween(prop, to, duration, curve = ease, then = null) {
  const from = state[prop]
  if (motion.matches || from === to || duration === 0) {
    delete anim[prop]
    state[prop] = to
    if (then) then()
  } else anim[prop] = { start: performance.now(), duration, from, to, curve, then }
  later()
}
function announce() {
  if (scanOnly) {
    const summary = resultSummary(rooms[3].items, state.excluded)
    el('scan-count').textContent = summary.count
    el('scan-total').textContent = summary.price == null ? '—' : dollars(summary.price)
    el('total-label').textContent = summary.label
  }
  const count = rooms[state.room].items.filter(
    (item, i) => item[1] != null && !(state.excluded & (1 << i)),
  ).length
  reader.textContent =
    rooms[state.room].title +
    ' — ' +
    (state.priceMode
      ? count + ' included. Estimated total ' + dollars(estimate(state.room, state.excluded)) + ' USD.'
      : 'Room view.')
}
function mode(price) {
  if (price === state.priceMode || modal) return
  cancelPin()
  state.priceMode = price
  state.hover = null
  tween(
    'p',
    Number(price),
    Math.abs(Number(price) - state.p) * (price ? 1750 : 1050),
    (t) => 0.24 * t + 0.76 * ease(t),
  )
  tween('thumb', Number(price), 360)
  announce()
}
function entry() {
  return rooms[state.room].items[state.selected]
}
function reprice() {
  state.excluded = masks[state.room]
  tween('total', estimate(state.room, state.excluded), 580)
  announce()
}
function openItem(index) {
  if (!state.priceMode || modal || placing || !rooms[state.room].items[index]) return
  opener = 'tag' + index
  modal = true
  state.selected = index
  state.hover = null
  state.detail = 0.001
  const pt = active.geometry.points[index]
  dialog.classList.toggle('left', pt[0] > active.img.width * 0.51)
  el('correct').hidden = state.room !== 3
  el('sort').value = 'similar'
  tween('detail', 1, 300)
  updateItem()
  el('products').replaceChildren()
  el('match-type').textContent = ''
  el('store-state').textContent = 'Looking for similar pieces…'
  dialog.showModal()
  dialog.scrollTop = 0
  compareItem()
}
function updateItem() {
  const item = entry(),
    included = !(state.excluded & (1 << state.selected))
  el('detail-title').textContent = item[0]
  el('chosen-price').textContent = dollars(item[1])
  const info = item.offer?.sold
    ? 'Selection unavailable · Choose another price'
    : item.offer
      ? item.offer.shop + ' · ' + (item.offer.live ? 'Store price' : 'Saved price')
      : state.room === 3
        ? 'No confirmed price'
        : item[1] == null
          ? 'Choose a store price'
          : item[2] + ' · Example price'
  el('piece-info').textContent = info
  el('toggle').textContent = included ? 'Remove from total' : 'Add to total'
  el('toggle').hidden = item[1] == null
  // Locks only affect the budget, which the phone scanner does not offer.
  el('lock').hidden = scanOnly || !item.offer
  el('lock').setAttribute('aria-pressed', String(!!item.locked))
  el('lock').textContent = item.locked ? 'Locked' : 'Lock'
  el('lock').setAttribute('aria-label', 'Lock ' + item[0] + ' in the budget')
  for (const name of ['eBay', 'Amazon'])
    el(name.toLowerCase()).href = marketURL(name, item.kind, item.feature)
  drawCrop()
}
function drawCrop() {
  const cv = el('sample'),
    cx = cv.getContext('2d')
  const [, , , , x, y, w, h] = active.geometry.points[state.selected]
  const scale = Math.max(cv.width / w, cv.height / h),
    sw = cv.width / scale,
    sh = cv.height / scale
  cx.drawImage(
    active.img,
    limit(x + (w - sw) / 2, 0, active.img.width - sw),
    limit(y + (h - sh) / 2, 0, active.img.height - sh),
    sw,
    sh,
    0,
    0,
    cv.width,
    cv.height,
  )
}
function getFeature(piece, index) {
  if (piece.feature) return Promise.resolve(piece.feature)
  if (piece.job) return piece.job
  const p = active.geometry.points[index]
  const [, , , , x, y, w, h] = p
  const cv = canvas(512, 512),
    c = cv.getContext('2d')
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 512, 512)
  c.scale(512 / w, 512 / h)
  c.translate(-x, -y)
  const mask = active.geometry.silhouettes[index]
  if (mask) c.clip(new Path2D(mask))
  c.drawImage(active.img, 0, 0)
  const pixels = c.getImageData(0, 0, 512, 512).data
  const fallback = { tone: tone(pixels) }
  piece.job = vision('match', pixels, w, h)
    .catch(() => fallback)
    .then((result) => (piece.feature = result))
  return piece.job
}
function line(parent, tag, txt, cls) {
  const node = document.createElement(tag)
  node.textContent = txt
  node.className = cls || ''
  parent.append(node)
  return node
}
const ebayOn = Boolean(document.querySelector('meta[name="inlay-ebay"]'))
async function moreListings(kind) {
  if (!ebayOn) return []
  try {
    const res = await fetch('/api/ebay?kind=' + encodeURIComponent(kind), {
      headers: { 'X-Inlay': 'browse' },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return []
    const hits = await res.json()
    return Array.isArray(hits) ? hits : []
  } catch {
    return []
  }
}
function paintOffers(data, item, waiting, extra = []) {
  const opts = data.find(item.kind, item.feature, el('sort').value, item.offer)
  el('match-type').textContent = item.feature?.vector
    ? 'Matched by shape and color'
    : 'Matching by color only'
  const output = el('products')
  output.replaceChildren()
  const fresh = opts.filter((o) => o.live)
  const checked = new Set(fresh.map((o) => o.host)).size
  const stamp = new Date(data.date + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  el('store-state').textContent = waiting
    ? 'Checking availability…'
    : !opts.length
      ? 'No matches available. Try a marketplace below.'
      : (checked ? checked + ' store' + (checked === 1 ? '' : 's') + ' checked · ' : '') +
        (fresh.length < opts.length ? 'Saved prices from ' + stamp : 'Prices checked just now')
  for (const [i, p] of [...opts, ...extra].entries()) {
    if (i === opts.length) line(output, 'h3', 'eBay · Keyword results', 'ebay-subhead')
    const card = line(output, 'div', '', 'product'),
      a = line(card, 'a', '')
    a.href = p.url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.title = 'View at ' + p.shop
    if (state.atlas && Number.isInteger(p.tile)) {
      const thumb = line(a, 'canvas', '')
      thumb.width = thumb.height = 128
      thumb.setAttribute('aria-hidden', 'true')
      thumbnail(thumb.getContext('2d'), state.atlas, p.tile, 0, 0, 128)
    } else {
      const img = line(a, 'img', '')
      img.alt = ''
      img.loading = 'lazy'
      img.referrerPolicy = 'no-referrer'
      img.onerror = () => (img.hidden = true)
      if (p.photo) img.src = p.photo
      else img.hidden = true
    }
    const copy = line(a, 'div', '', 'copy')
    line(copy, 'span', p.shop + (!p.live ? ' · Saved' : ''), 'shop')
    line(copy, 'strong', p.name)
    if (p.variant) line(copy, 'span', p.variant, 'variant')
    const yes = p.id === item.offer?.id && !(state.excluded & (1 << state.selected))
    const choose = line(card, 'button', dollars(p.price / 100), 'offer')
    choose.setAttribute('aria-pressed', yes)
    choose.setAttribute('aria-label', 'Use ' + p.name + ' from ' + p.shop + ' at ' + dollars(p.price / 100))
    choose.disabled = waiting
    line(choose, 'span', yes ? 'Selected' : 'Use price')
    choose.onclick = () => {
      if (entry() !== item) return
      item.offer = p
      item[1] = p.price / 100
      masks[state.room] &= ~(1 << state.selected)
      reprice()
      closeItem()
      notify(p.shop + ' · ' + dollars(item[1]) + (item.locked ? ' locked in' : ' included'))
    }
  }
}
async function compareItem() {
  const item = entry(),
    id = ++lastRequest
  try {
    const data = await catalog()
    if (id !== lastRequest) return
    const storeCheck = data.refresh([item.kind])
    const listings = moreListings(item.kind)
    await getFeature(item, state.selected)
    if (id !== lastRequest) return
    updateItem()
    paintOffers(data, item, true)
    const [, extra] = await Promise.all([storeCheck, listings])
    if (id !== lastRequest) return
    // A comparison omits sold products and merges variants, so absence from
    // the ranked matches is not evidence that a choice or its lock disappeared.
    const previous = item[1]
    let changed = refreshRoomPrices(rooms[state.room].items, data)
    if (item.offer?.marketplace) {
      const current = extra.find((o) => o.id === item.offer.id)
      if (!current || current.price !== item.offer.price || current.live !== item.offer.live) {
        item.offer = current
        if (!current) item.locked = false
        item[1] = current ? current.price / 100 : null
        changed = true
      }
    }
    if (changed) {
      reprice()
      updateItem()
      if (!item.offer || item.offer.sold)
        el('piece-info').textContent = 'Selection unavailable · Choose another price'
      else if (previous != null && previous !== item[1])
        el('piece-info').textContent = 'Price changed from ' + dollars(previous) + ' · ' + item.offer.shop
    }
    paintOffers(data, item, false, extra)
  } catch {
    if (id === lastRequest)
      el('store-state').textContent = 'Store search is unavailable. Try the links below.'
  }
}
el('sort').onchange = compareItem
function closeItem() {
  if (!modal) return
  ++lastRequest
  dialog.close()
  state.hover = null
  tween('detail', 0, 190, ease, () => {
    modal = false
    state.selected = -1
    afterPaint = () => controls.querySelector('[data-id="' + opener + '"]')?.focus({ preventScroll: true })
  })
}
el('toggle').onclick = () => {
  if (modal) {
    masks[state.room] ^= 1 << state.selected
    reprice()
    closeItem()
  }
}
el('lock').onclick = () => {
  if (!modal || !entry()?.offer) return
  entry().locked = !entry().locked
  updateItem()
  later()
}
function act(id) {
  if (!nowReady || modal || placing) return
  if (id === 'room' || id === 'prices') mode(id === 'prices')
  else if (id === 'prev' || id === 'next') switchRoom(id === 'next' ? 1 : -1)
  else if (id.startsWith('tag') || id.startsWith('hot')) openItem(Number(id.slice(3)))
}
function syncTools() {
  if (scanOnly) {
    pin.hidden = rooms[3].items.length >= maxTags
    pin.textContent = placing ? 'Cancel' : '＋ Add tag'
    pin.setAttribute('aria-label', placing ? 'Cancel tag placement' : 'Add a tag')
    return
  }
  const F = frame(W, H, active.img.width, active.img.height, st, sb, state.room === 3)
  const btn = el('imports'),
    compact = F.mini || F.phone
  btn.style.top = F.top + 'px'
  btn.style.right = F.margin + (compact ? 94 : 110) + (W > 575 ? (compact ? 108 : 144) : 0) + 'px'
  btn.style.height = (F.mini ? 34 : F.phone ? 37 : 44) + 'px'
  const budget = el('budget')
  budget.style.top = btn.style.top
  budget.style.height = btn.style.height
  budget.style.right = parseFloat(btn.style.right) + btn.offsetWidth + 8 + 'px'
  const list = el('shopping')
  list.style.top = btn.style.top
  list.style.height = btn.style.height
  list.style.right = parseFloat(budget.style.right) + budget.offsetWidth + 8 + 'px'
  pin.hidden = state.room !== 3 || !state.priceMode || rooms[3].items.length >= maxTags
  pin.style.bottom = H - F.bottom + (F.phone ? 7 : F.mini ? 1 : 7) + 'px'
  pin.style.right = 'auto'
  pin.style.left = W / 2 + (F.mini ? 103 : F.phone ? 117 : 129) + 'px'
  pin.classList.toggle('compact', W < 398)
  pin.textContent = placing ? '×' : W < 398 ? '＋' : '＋ Tag'
  pin.setAttribute('aria-label', placing ? 'Cancel tag placement' : 'Add a tag')
  if (W < 327) {
    pin.style.left = 'auto'
    pin.style.right = '4px'
    pin.style.bottom = H - F.bottom + 57 + 'px'
  }
}
function sync() {
  const interactive = targets.filter((t) => t.id !== 'backdrop')
  const ids = interactive.map((t) => t.id)
  const key = ids.join('/') + (modal ? 'd' : '')
  const panel = controls
  if (key !== signature) {
    signature = key
    controls.inert = modal || placing
    for (const b of Array.from(panel.querySelectorAll('button'))) if (!ids.includes(b.dataset.id)) b.remove()
    for (const id of ids) {
      if (panel.querySelector('[data-id="' + id + '"]')) continue
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.id = id
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        act(id, e.detail === 0)
      })
      b.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'touch') {
          state.hover = id
          later()
        }
      })
      b.addEventListener('pointerleave', () => {
        if (state.hover === id) {
          state.hover = null
          later()
        }
      })
      b.addEventListener('focus', () => {
        if (b.matches(':focus-visible')) {
          state.hover = id
          later()
        }
      })
      b.addEventListener('blur', () => {
        if (state.hover === id) {
          state.hover = null
          later()
        }
      })
      panel.append(b)
    }
  }
  for (const t of interactive) {
    const b = panel.querySelector('[data-id="' + t.id + '"]')
    if (!b) continue
    const pos = 'left:' + t.x + 'px;top:' + t.y + 'px;width:' + t.w + 'px;height:' + t.h + 'px'
    if (b._pos !== pos) {
      b.style.cssText = pos
      b._pos = pos
    }
    if (t.hidden) {
      b.tabIndex = -1
      b.setAttribute('aria-hidden', 'true')
    } else if (b.getAttribute('aria-label') !== t.label) b.setAttribute('aria-label', t.label)
    if (t.pressed !== undefined && String(t.pressed) !== b.getAttribute('aria-pressed'))
      b.setAttribute('aria-pressed', String(t.pressed))
  }
  if (afterPaint) {
    const cb = afterPaint
    afterPaint = null
    cb()
  }
}
function update(t) {
  raf = 0
  if (!active) return
  for (const [key, a] of Object.entries(anim)) {
    const p = motion.matches ? 1 : limit((t - a.start) / a.duration)
    state[key] = mix(a.from, a.to, a.curve(p))
    if (p >= 1) {
      delete anim[key]
      if (a.then) a.then()
    }
  }
  if (planner.active) state.panelTop = el('planner').getBoundingClientRect().top
  targets = paint(ctx, W, H, active.img, active.grid, state, st, sb)
  if (overlay) {
    const amount = motion.matches ? 1 : ramp(t - overlay.start, 0, 720)
    if (amount < 1) {
      alpha(ctx, 1 - amount, () => ctx.drawImage(overlay.image, 0, 0, W, H))
      later()
    } else overlay = null
  }
  sync()
  syncTools()
  if (Object.keys(anim).length) later()
}
async function switchRoom(delta) {
  if (scanOnly && (delta !== 0 || requested !== 3 || !rooms[3])) return
  if ((modal || planner.active) && delta) return
  cancelPin()
  const serial = ++loadSerial
  requested = (requested + delta + rooms.length) % rooms.length
  let hero
  try {
    hero = await getAsset(requested, W / H < 1.2)
  } catch (err) {
    if (serial !== loadSerial) return
    requested = state.room
    if (!active) document.getElementById('start').innerHTML = '<span>Room unavailable</span>'
    else reader.textContent = 'Could not load this room.'
    return
  }
  if (serial !== loadSerial) return
  if (delta && active && !motion.matches) {
    const image = canvas(screenEl.width, screenEl.height)
    image.getContext('2d').drawImage(screenEl, 0, 0)
    overlay = { image, start: performance.now() }
  }
  if (active && active !== hero) active.grid = null
  active = hero
  if (!active.grid) active.grid = makeGrid(canvas, active.img.width, active.img.height, active.geometry)
  if (state.room !== requested || (requested === 3 && state.total !== estimate(3, masks[3]))) {
    delete anim.total
    state.room = requested
    state.excluded = masks[state.room]
    state.total = estimate(state.room, state.excluded)
    state.selected = -1
    state.detail = 0
    state.hover = null
  }
  const room = rooms[requested]
  document.getElementById('heading').textContent = 'Inlay. ' + room.title + ', ' + room.type
  document.title = room.title + ' — Inlay'
  nowReady = true
  stage.classList.add('ready')
  if (scanOnly) {
    el('scan-home').hidden = true
    el('scan-results').hidden = false
  }
  announce()
  later()
  if (scanOnly) return
  requestAnimationFrame(() => document.getElementById('start').classList.add('ready'))
  for (let i = 1; i < rooms.length; i++) getAsset((requested + i) % rooms.length, W / H < 1.2).catch(() => {})
}
function measure() {
  const tall = W / H < 1.2
  W = stage.clientWidth
  H = stage.clientHeight
  D = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4500000 / Math.max(W * H, 1)))
  const css = getComputedStyle(stage)
  st = parseFloat(css.paddingTop) || 0
  sb = parseFloat(css.paddingBottom) || 0
  if (scanOnly)
    state.inset = Math.max(10, parseFloat(css.paddingLeft) || 0, parseFloat(css.paddingRight) || 0)
  screenEl.width = Math.round(W * D)
  screenEl.height = Math.round(H * D)
  ctx.setTransform(D, 0, 0, D, 0, 0)
  overlay = null
  if (scanOnly) later()
  else if (!active || W / H < 1.2 !== tall) switchRoom(0)
  else later()
}
function cancelPin() {
  if (!placing) return
  placing = false
  stage.style.cursor = ''
  controls.inert = false
  notify('')
  later()
}
function launchPicker() {
  if (scanOnly || !active || modal) return
  cancelPin()
  el('clearPhoto').hidden = rooms.length === 3
  el('failure').textContent = ''
  el('choice').hidden = false
  el('scanning').hidden = true
  picker.showModal()
}
const scanner = createScanner({
  catalog,
  vision,
  stopEngine,
  onCapture(capture) {
    launchPicker()
    scan(null, capture)
  },
  onFallback(message) {
    launchPicker()
    el('failure').textContent = message
    el('openPhoto').focus()
  },
})
function startScan(demo) {
  if (scanOnly && demo) return
  el('failure').textContent = ''
  ++photoJob
  picker.close()
  scanner.start(demo)
}
el('imports').onclick = launchPicker
el('open-camera').onclick = () => startScan(false)
el('openPhoto').onclick = () => el('fileInput').click()
el('fileInput').onchange = (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (f) scan(f)
}
el('demo').onclick = () => startScan(true)
function acceptsImage() {
  return (
    (scanOnly ? !active && !picker.open : active) &&
    !modal &&
    !scanner.active &&
    !kinds.open &&
    !planner.active &&
    !shopping.active &&
    (!picker.open || el('scanning').hidden)
  )
}
function receiveImage(file) {
  if (!acceptsImage() || !file?.type.startsWith('image/')) return
  if (!picker.open) launchPicker()
  scan(file)
}
window.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes('Files')) return
  e.preventDefault()
  if (acceptsImage() && !picker.open) el('drop-image').hidden = false
})
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) el('drop-image').hidden = true
})
window.addEventListener('drop', (e) => {
  e.preventDefault()
  el('drop-image').hidden = true
  receiveImage(e.dataTransfer.files[0])
})
window.addEventListener('paste', (e) => {
  const image = Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith('image/'))
  if (image && acceptsImage()) {
    e.preventDefault()
    receiveImage(image)
  }
})
async function decode(file) {
  const img = new Image()
  if (!file || file.size > 30 * 1024 * 1024 || file.type === 'image/svg+xml')
    throw Error('Pick a JPEG, PNG or WebP under 30 MB.')
  const u = URL.createObjectURL(file)
  try {
    img.src = u
    await img.decode()
    const scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight))
    const cv = canvas(
      Math.max(1, Math.round(img.naturalWidth * scale)),
      Math.max(1, Math.round(img.naturalHeight * scale)),
    )
    if (Math.min(cv.width, cv.height) < 110) throw Error()
    const c = cv.getContext('2d')
    c.fillStyle = '#252420'
    c.fillRect(0, 0, cv.width, cv.height)
    c.drawImage(img, 0, 0, cv.width, cv.height)
    return cv
  } catch {
    throw Error('Could not read this image. Try a larger JPEG, PNG or WebP.')
  } finally {
    URL.revokeObjectURL(u)
  }
}
// The second look can reorder pieces. Find the one under the tapped tag.
function samePiece(live, objects) {
  if (!live) return -1
  const inside = ({ box }) => live.ax >= box[0] && live.ax <= box[2] && live.ay >= box[1] && live.ay <= box[3]
  const distance = (o) => Math.hypot(o.ax - live.ax, o.ay - live.ay) + (o.kind === live.kind ? 0 : 0.2)
  const near = objects.filter(inside).sort((a, b) => distance(a) - distance(b))
  return objects.indexOf(near[0])
}
async function scan(file, capture = null) {
  const id = ++photoJob
  el('scanning').hidden = false
  el('choice').hidden = true
  if (scanOnly) {
    el('failure').textContent = ''
    picker.showModal()
  }
  const note = (msg) => {
    if (id === photoJob) el('scanLabel').textContent = msg
  }
  note(capture ? 'Preparing your scan…' : 'Preparing your photo…')
  try {
    const img = capture?.img ?? (await decode(file))
    if (id !== photoJob) return
    let failed = false
    const data = await catalog()
    if (id !== photoJob) return
    // Live tags use the fast model alone. Look again with both once the view is still.
    note('Loading recognition on this device…')
    const cv = canvas(512, 512),
      c = cv.getContext('2d')
    c.drawImage(img, 0, 0, 512, 512)
    const result = await vision('scan', c.getImageData(0, 0, 512, 512).data, img.width, img.height, note).catch(
      () => {
        if (capture?.result) return capture.result
        failed = true
        return {
          objects: [],
          plane: [
            img.width * 0.18,
            img.height * 0.12,
            img.width * 0.82,
            img.height * 0.7,
            img.width * 0.5,
            img.height * 0.43,
            img.width * 0.064,
          ],
        }
      },
    )
    if (id !== photoJob) return
    note('Checking store prices…')
    await data.refresh(result.objects.map((o) => o.kind))
    if (id !== photoJob) return
    const room = personalRoom(img, result, data)
    if (capture) room.type = 'Scan'
    if (scanOnly) {
      // Stretch a tiny color sample behind letterboxed images, keeping the
      // full-resolution photo and all hit tests in the same original frame.
      state.ambient = canvas(14, 14)
      const c = state.ambient.getContext('2d')
      c.imageSmoothingQuality = 'high'
      c.drawImage(img, 0, 0, 14, 14)
    }
    rooms[3] = room
    masks[3] = 0
    requested = 3
    overlay = null
    state.hover = null
    state.excluded = 0
    state.total = estimate(3, 0)
    picker.close()
    state.p = 0
    state.thumb = 0
    state.priceMode = false
    anim = {}
    await switchRoom(0)
    later()
    mode(true)
    const tapped = samePiece(capture?.result?.objects[capture.index], result.objects)
    if (tapped >= 0 && room.items[tapped] && rooms[state.room] === room) {
      openItem(tapped)
      return
    }
    const saved = room.items.some((i) => i.offer && !i.offer.live)
    if (!room.items.length)
      notify((failed ? 'Recognition unavailable.' : 'No clear matches.') + ' Use + to tag a piece.', 8500)
    else if (!scanOnly)
      notify(
        room.items.length +
          ' similar item' +
          (room.items.length === 1 ? '' : 's') +
          (saved ? ' · Includes saved prices' : ' · Select a tag to compare'),
        3500,
      )
  } catch (err) {
    if (id === photoJob) {
      if (scanOnly) picker.close()
      else el('choice').hidden = false
      el('scanning').hidden = true
      el('failure').textContent = err.message || 'Could not load the catalog. Please try again.'
    }
  }
}
async function clearScan() {
  if (rooms.length < 4) return
  if (scanOnly) {
    ++photoJob
    ++lastRequest
    ++loadSerial
    cancelPin()
    active = null
    state.ambient = null
    nowReady = false
    anim = {}
    state.selected = -1
    state.detail = 0
    state.hover = null
    state.room = requested = 0
    state.priceMode = false
    signature = ''
    targets = []
    controls.replaceChildren()
    ctx.clearRect(0, 0, W, H)
    stage.classList.remove('ready')
    el('scan-results').hidden = true
    pin.hidden = true
    el('scan-home').hidden = false
    el('failure').textContent = ''
    el('open-camera').focus({ preventScroll: true })
    el('heading').textContent = 'Inlay'
    document.title = 'Inlay — Scan a room'
    reader.textContent = 'Scan cleared.'
    notify('')
  }
  picker.close()
  stopEngine()
  if (requested === 3 || state.room === 3) {
    requested = 0
    await switchRoom(0)
  }
  if (state.room === 3) {
    notify('Could not change room. Please try again.')
    return
  }
  rooms.length = 3
  masks[3] = 0
  overlay = null
  el('sample').getContext('2d').clearRect(0, 0, 800, 288)
  el('products').replaceChildren()
  later()
  if (!scanOnly) notify('Scan removed from this tab.')
}
el('clearPhoto').onclick = clearScan
function closePopup(d) {
  if (d === dialog) {
    closeItem()
    return
  }
  if (d === picker) {
    ++photoJob
    if (!el('scanning').hidden) stopEngine()
  }
  d.close()
}
for (const d of [picker, kinds, dialog]) {
  d.querySelector('.x').onclick = () => closePopup(d)
  d.oncancel = (e) => {
    e.preventDefault()
    closePopup(d)
  }
  d.onclick = (e) => {
    if (e.target !== d) return
    const rect = d.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientY < rect.top || e.clientX > rect.right || e.clientY > rect.bottom)
      closePopup(d)
  }
}
for (const [k, title] of Object.entries(names)) el('kind').add(new Option(title, k))
pin.onclick = () => {
  if (placing) {
    cancelPin()
    return
  }
  placing = true
  stage.style.cursor = 'crosshair'
  controls.inert = true
  notify('Tap a piece in your photo.', 0)
  later()
}
el('correct').onclick = () => {
  editing = state.selected
  el('kind').value = entry().kind
  el('deleteKind').hidden = false
  closeItem()
  kinds.showModal()
}
stage.addEventListener('click', (e) => {
  if (!placing || e.target === pin || e.target.closest('button')) return
  const img = active.img,
    F = frame(W, H, img.width, img.height, st, sb, true)
  const x = (e.clientX - F.x) / F.dw,
    y = (e.clientY - F.y) / F.dh
  if (x < 0 || x > 1 || y < 0 || y > 1) {
    notify('Tap inside the photo.', 0)
    return
  }
  editing = -1
  pendingPoint = { x, y }
  cancelPin()
  el('deleteKind').hidden = true
  el('kind').value = 'chair'
  kinds.showModal()
})
el('deleteKind').onclick = () => {
  const r = rooms[3],
    i = editing
  if (i < 0 || !r?.items[i]) return
  r.items.splice(i, 1)
  const low = (1 << i) - 1
  masks[3] = (masks[3] & low) | ((masks[3] >> (i + 1)) << i)
  kinds.close()
  state.selected = -1
  state.detail = 0
  delete anim.detail
  modal = false
  rebuild(r, canvas)
  reprice()
}
el('saveKind').onclick = async () => {
  const kind = el('kind').value,
    r = rooms[3],
    pos = editing
  const item = pos < 0 ? manualPiece(pendingPoint, kind, active.img) : r.items[pos]
  kinds.close()
  try {
    const data = await catalog()
    notify('Checking prices…', 0)

    await data.refresh([kind])
    if (
      r !== rooms[3] ||
      state.room !== 3 ||
      !item ||
      (pos >= 0 && r.items[pos] !== item) ||
      (r.items.length >= maxTags && pos < 0)
    ) {
      notify('')
      return
    }
    if (pos < 0) {
      r.items.push(item)
      rebuild(r, canvas)
    }
    const index = r.items.indexOf(item)
    await getFeature(item, index)
    if (r !== rooms[3] || state.room !== 3 || r.items[index] !== item) {
      notify('')
      return
    }
    item.kind = kind
    item[0] = names[kind]
    item.offer = data.find(kind, item.feature)[0]
    item.locked = false
    item[1] = item.offer ? item.offer.price / 100 : null
    masks[3] &= ~(1 << index)
    reprice()
    notify('')
    openItem(index)
  } catch {
    notify('Price search is unavailable. Try again.')
  }
}
window.addEventListener('keydown', (e) => {
  if (
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    !active ||
    modal ||
    kinds.open ||
    picker.open ||
    planner.active ||
    shopping.active ||
    scanner.active
  )
    return
  if (!scanOnly && e.key.toLowerCase() === 'b') {
    el('budget').click()
    return
  }
  if (placing) {
    if (e.key === 'Escape') cancelPin()
    if (e.key === 'Enter') {
      e.preventDefault()
      editing = -1
      pendingPoint = { x: 0.5, y: 0.5 }
      cancelPin()
      el('deleteKind').hidden = true
      kinds.showModal()
    }
    return
  }
  if (scanOnly) return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    switchRoom(e.key === 'ArrowLeft' ? -1 : 1)
  } else if (e.key === 'Escape') mode(false)
  else if (e.key.toLowerCase() === 'p' || (e.code === 'Space' && e.target.tagName !== 'BUTTON')) {
    e.preventDefault()
    if (!e.repeat) mode(!state.priceMode)
  }
})
let touch = null
// Smaller foreground pieces win when the silhouettes overlap.
const hitCtx = canvas(1, 1).getContext('2d')
const hitCache = new WeakMap()
function hitPiece(event) {
  if (!active || !state.priceMode || state.p < 0.85 || modal || placing || planner.active) return -1
  const g = active.geometry,
    shapes = g.silhouettes
  if (!hitCache.has(shapes)) {
    hitCache.set(
      shapes,
      shapes
        .map((d, i) => ({
          path: new Path2D(d),
          i,
          area: g.points[i][6] * g.points[i][7],
        }))
        .sort((a, b) => a.area - b.area),
    )
  }
  const F = frame(W, H, active.img.width, active.img.height, st, sb, state.room === 3)
  const x = (event.clientX - F.x) / F.scale,
    y = (event.clientY - F.y) / F.scale
  return hitCache.get(shapes).find((shape) => hitCtx.isPointInPath(shape.path, x, y))?.i ?? -1
}
controls.addEventListener('click', (e) => {
  if (e.target !== controls) return
  const i = hitPiece(e)
  if (i >= 0) openItem(i)
})
controls.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || e.target !== controls) return
  const i = hitPiece(e)
  controls.style.cursor = i >= 0 ? 'pointer' : ''
  const next = i >= 0 ? 'hot' + i : null
  if (state.hover !== next) {
    state.hover = next
    later()
  }
})
controls.addEventListener('pointerleave', () => {
  state.hover = null
  controls.style.cursor = ''
  later()
})
stage.addEventListener('pointerdown', (e) => {
  if (
    e.pointerType === 'touch' &&
    !scanOnly &&
    !modal &&
    !picker.open &&
    !scanner.active &&
    !kinds.open &&
    !planner.active &&
    !placing &&
    e.isPrimary &&
    e.target.tagName !== 'BUTTON'
  )
    touch = [e.clientX, e.clientY, e.pointerId]
})
stage.addEventListener('pointercancel', () => {
  touch = null
})
stage.addEventListener('pointerup', (e) => {
  if (!touch || e.pointerId !== touch[2]) return
  const dx = e.clientX - touch[0],
    dy = e.clientY - touch[1]
  touch = null
  if (Math.abs(dx) > 55 && Math.abs(dx) > 2 * Math.abs(dy)) switchRoom(dx < 0 ? 1 : -1)
})
if (scanOnly) {
  setupMobile(el, closeItem)
  el('retake').onclick = () => {
    if (!modal && !kinds.open) clearScan()
  }
  measure()
} else getAsset(0, innerWidth / innerHeight < 1.2).catch(() => {})
window.addEventListener('resize', measure)
openSharedList()
Promise.allSettled(
  ['400 16px InlaySans', '700 16px InlayBold', '400 48px InlaySerif'].map((f) => document.fonts.load(f)),
).then(() => {
  measure()
})
