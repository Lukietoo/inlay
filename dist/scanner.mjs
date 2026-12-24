import { names } from './market.mjs'
import { acquireCamera, stopTracks, framing, luma, moved, positionTags, cameraHint } from './scan-model.mjs'

const el = (id) => document.getElementById(id)
function surface(width, height) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c
}

function renderTags(layer, frame, objects, book, select) {
  const w = layer.clientWidth,
    h = layer.clientHeight
  const d = Math.min(2, window.devicePixelRatio || 1)
  const lines = surface(w * d, h * d),
    ctx = lines.getContext('2d')
  lines.style.width = w + 'px'
  lines.style.height = h + 'px'
  lines.setAttribute('aria-hidden', 'true')
  ctx.scale(d, d)
  const bounds = {
    width: w,
    top: el('stop-camera').getBoundingClientRect().bottom + 10,
    bottom: el('scan-hint').getBoundingClientRect().top - 12,
  }
  const chips = positionTags(objects, frame, bounds)
  layer.replaceChildren(lines)
  for (const p of chips) {
    const obj = objects[p.index],
      name = names[obj.kind]
    const offer = book.find(obj.kind, obj.feature)[0]
    const value = offer
      ? (offer.price / 100).toLocaleString('en-US', {
          style: 'currency',
          currency: 'USD',
          minimumFractionDigits: offer.price % 100 ? 2 : 0,
        })
      : null
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(p.cx, p.cy)
    ctx.strokeStyle = '#1d171488'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 1.25
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2)
    ctx.fillStyle = '#191410a8'
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2)
    ctx.fillStyle = 'white'
    ctx.fill()
    const button = document.createElement('button')
    button.className = p.compact ? 'live-tag compact' : 'live-tag'
    button.style.cssText =
      'left:' + p.left + 'px;top:' + p.top + 'px;width:' + p.w + 'px;height:' + p.h + 'px'
    button.textContent = name
    button.setAttribute('aria-label', 'Freeze and compare ' + name + (value ? ', estimated ' + value : ''))
    const price = document.createElement('strong')
    price.textContent = value || 'Compare'
    button.append(price)
    button.onclick = () => select(p.index)
    layer.append(button)
  }
  return chips.length
}

// Video playback is independent of inference. At most one worker request can
// run at a time. A moving scene invalidates both visible and pending matches.
export function createScanner({ catalog, vision, stopEngine, onCapture, onFallback }) {
  const panel = el('scanner'),
    video = el('feed'),
    layer = el('detected')
  const freeze = el('freeze'),
    next = el('next-sample'),
    hint = el('scan-hint')
  const sample = document.createElement('img')
  sample.id = 'sample-feed'
  sample.alt = ''
  sample.hidden = true
  video.after(sample)
  const examples = ['canyon', 'loft', 'tide']
  let active = null
  function current(s) {
    return s === active && !document.hidden && panel.open
  }
  function setHint(message) {
    if (hint.textContent !== message) hint.textContent = message
  }
  function invalidate(s) {
    s.last = null
    s.epoch++
    layer.replaceChildren()
  }
  function stop() {
    const s = active
    if (!s) return
    active = null
    clearTimeout(s.timer)
    clearTimeout(s.startup)
    s.observer?.disconnect()
    stopTracks(s.stream)
    video.pause()
    video.srcObject = null
    sample.removeAttribute('src')
    invalidate(s)
    if (s.processing) stopEngine()
    if (panel.open) panel.close()
  }
  function fail(s, message) {
    if (s !== active) return
    stop()
    onFallback(message)
  }
  function geometry(s) {
    const width = s.stream ? video.videoWidth : sample.naturalWidth
    const height = s.stream ? video.videoHeight : sample.naturalHeight
    return framing(width, height, panel.clientWidth, panel.clientHeight, s.demo)
  }
  function draw(s, frame, c) {
    c.drawImage(
      s.stream ? video : sample,
      frame.sx,
      frame.sy,
      frame.sw,
      frame.sh,
      0,
      0,
      c.canvas.width,
      c.canvas.height,
    )
  }
  function readMotion(s, frame) {
    draw(s, frame, s.probe)
    return luma(s.probe.getImageData(0, 0, 24, 18).data)
  }
  function capture(s, frame) {
    const scale = Math.min(1, 1600 / Math.max(frame.sw, frame.sh))
    const img = surface(Math.max(1, Math.round(frame.sw * scale)), Math.max(1, Math.round(frame.sh * scale)))
    draw(s, frame, img.getContext('2d'))
    return img
  }
  function take(index = null) {
    const s = active
    if (!s || !current(s) || freeze.disabled) return
    try {
      const frame = geometry(s)
      if (!frame) return
      // A tag refers to the exact analyzed frame. Reuse its masks while the
      // scene is stable. If the phone moved, scan a fresh image instead.
      const match = s.last
      const stable = match && !moved(match.signature, readMotion(s, frame))
      if (index !== null && !stable) {
        invalidate(s)
        setHint('Hold still to update prices')
        return
      }
      const payload = stable ? { img: match.img, result: match.result, index } : { img: capture(s, frame) }
      stop()
      onCapture(payload)
    } catch {
      fail(s, 'The frame was unavailable. Try again or choose a photo.')
    }
  }
  async function detect(s, frame, signature) {
    const epoch = s.epoch
    s.processing = true
    panel.dataset.busy = 'true'
    setHint('Finding furniture…')
    try {
      const img = capture(s, frame)
      s.input.drawImage(img, 0, 0, 512, 512)
      const data = s.input.getImageData(0, 0, 512, 512).data
      const [result, book] = await Promise.all([
        vision('live', data, img.width, img.height, (msg) => {
          if (current(s) && s.epoch === epoch) setHint(msg)
        }),
        catalog(),
      ])
      if (!current(s) || s.epoch !== epoch) return
      const visible = geometry(s)
      if (!visible || moved(signature, readMotion(s, visible))) return
      const count = result.objects.length
      const visibleTags = renderTags(layer, frame, result.objects, book, take)
      s.last = { img, result, signature }
      setHint(
        count
          ? count +
              (count === 1 ? ' piece' : ' pieces') +
              (visibleTags === count ? ' · Tap a price to compare' : ' · Freeze to compare all')
          : 'No clear matches yet. Freeze to add a tag.',
      )
      el('scan-pricing').textContent = 'Estimated USD · Check store prices after freezing'
    } catch {
      if (!current(s) || s.epoch !== epoch) return
      s.unavailable = true
      setHint('Live matching unavailable. Freeze the view to tag furniture.')
    } finally {
      if (current(s)) {
        s.processing = false
        panel.dataset.busy = 'false'
        s.after = performance.now() + 360
      }
    }
  }
  function poll(s) {
    if (!current(s)) return
    try {
      const frame = geometry(s)
      if (frame && !s.loading && (!s.stream || video.readyState >= 2)) {
        clearTimeout(s.startup)
        freeze.disabled = false
        const signature = readMotion(s, frame)
        const change = moved(s.prev, signature)
        s.prev = signature
        if (change || (s.last && moved(s.last.signature, signature))) {
          invalidate(s)
          s.stillSince = performance.now()
          if (!s.unavailable) setHint('Hold still to scan')
        }
        if (
          !s.last &&
          !s.unavailable &&
          !s.processing &&
          performance.now() >= s.after &&
          performance.now() - s.stillSince >= 260
        )
          detect(s, frame, signature)
      }
      if (current(s)) s.timer = setTimeout(() => poll(s), s.demo && s.last ? 500 : 145)
    } catch {
      fail(s, 'The camera feed was interrupted. Try again or choose a photo.')
    }
  }
  async function showSample(s) {
    s.loading = true
    next.disabled = true
    freeze.disabled = true
    invalidate(s)
    s.prev = null
    setHint('Loading sample…')
    sample.src = 'rooms/' + examples[s.scene] + '.png'
    try {
      await sample.decode()
    } catch {
      fail(s, 'The sample image is unavailable. Choose a photo instead.')
      return
    }
    if (!current(s)) return
    // A permission-free video source exercises the same playback, sampling
    // and cleanup path as a camera. Older browsers use the image directly.
    if (!s.sampleCanvas) {
      s.sampleCanvas = surface(1280, 720)
      if (s.sampleCanvas.captureStream) {
        try {
          s.stream = s.sampleCanvas.captureStream(4)
          video.srcObject = s.stream
          video.muted = true
          video.hidden = false
          s.sampleCanvas.getContext('2d').drawImage(sample, 0, 0, 1280, 720)
          const started = await Promise.race([
            video.play().then(() => true),
            new Promise((resolve) => setTimeout(() => resolve(false), 2000)),
          ])
          if (!current(s)) return
          if (!started) throw Error('No sample video')
          sample.hidden = true
        } catch {
          if (!current(s)) return
          stopTracks(s.stream)
          s.stream = null
          video.srcObject = null
          video.hidden = true
        }
      }
    }
    if (s.stream) {
      s.sampleCanvas.getContext('2d').drawImage(sample, 0, 0, 1280, 720)
      s.stream.getVideoTracks()[0]?.requestFrame?.()
    }
    s.loading = false
    next.disabled = false
  }
  async function start(demo = false) {
    if (active || document.hidden) return
    const s = (active = {
      demo,
      epoch: 0,
      scene: 0,
      after: 0,
      probe: surface(24, 18).getContext('2d', { willReadFrequently: true }),
      input: surface(512, 512).getContext('2d', { willReadFrequently: true }),
    })
    freeze.disabled = true
    next.hidden = !demo
    sample.hidden = !demo
    video.hidden = demo
    video.style.objectFit = demo ? 'contain' : 'cover'
    panel.dataset.camera = 'false'
    panel.dataset.busy = 'false'
    el('scan-mode').textContent = demo ? 'Sample scan' : 'Live camera'
    el('scan-pricing').textContent = demo ? 'Sample room · Camera off' : 'On this device · No recording'
    setHint(demo ? 'Loading sample…' : 'Waiting for camera access…')
    panel.showModal()
    try {
      if (demo) await showSample(s)
      else {
        const stream = await acquireCamera(navigator.mediaDevices, () => current(s))
        if (!stream) return
        if (!current(s)) return stopTracks(stream)
        s.stream = stream
        const ended = () => fail(s, 'The camera stopped. Reopen it or choose a photo.')
        for (const track of stream.getVideoTracks()) track.addEventListener('ended', ended, { once: true })
        s.startup = setTimeout(ended, 12000)
        setHint('Starting camera…')
        video.muted = true
        video.srcObject = stream
        await video.play()
        if (!current(s)) return
        panel.dataset.camera = 'true'
      }
      if (!current(s)) return
      s.observer = new ResizeObserver(() => {
        if (!current(s)) return
        s.prev = null
        invalidate(s)
      })
      s.observer.observe(panel)
      poll(s)
    } catch (error) {
      fail(s, cameraHint(error))
    }
  }
  next.onclick = () => {
    const s = active
    if (!s?.demo || s.loading) return
    s.scene = (s.scene + 1) % examples.length
    showSample(s)
  }
  freeze.onclick = () => take()
  video.onresize = () => {
    if (active) {
      active.prev = null
      invalidate(active)
    }
  }
  el('stop-camera').onclick = stop
  panel.oncancel = (e) => {
    e.preventDefault()
    stop()
  }
  panel.onclose = () => {
    if (!panel.open) stop()
  }
  window.addEventListener('pagehide', stop)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop()
  })
  return {
    start,
    stop,
    get active() {
      return !!active
    },
  }
}
