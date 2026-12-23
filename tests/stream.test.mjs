import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createScanner } from '../dist/scanner.mjs'

// Give the live-camera controller a deterministic video source and clock.
// These are the only browser services needed by the controller in this test.
function fixture(t, overrides = {}) {
  let now = 0,
    tone = 72
  const nodes = new Map()
  const element = () => ({
    style: {},
    dataset: {},
    clientWidth: 390,
    clientHeight: 844,
    readyState: 2,
    videoWidth: 720,
    videoHeight: 1280,
    after() {},
    setAttribute() {},
    removeAttribute() {},
    pause() {},
    async play() {},
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
    replaceChildren(...children) {
      this.children = children
    },
    append(child) {
      ;(this.children ??= []).push(child)
    },
    getBoundingClientRect: () => ({ top: 700, bottom: 64 }),
    getContext() {
      return {
        canvas: this,
        drawImage() {},
        scale() {},
        getImageData: (_, __, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(tone) }),
      }
    },
  })
  function el(id) {
    if (!nodes.has(id)) nodes.set(id, element())
    return nodes.get(id)
  }
  const doc = Object.assign(new EventTarget(), { hidden: false, getElementById: el, createElement: element })
  const track = Object.assign(new EventTarget(), { stop: t.mock.fn() })
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  const devices = { getUserMedia: t.mock.fn(overrides.camera ?? (async () => stream)) }
  const globals = {
    document: doc,
    window: new EventTarget(),
    navigator: { mediaDevices: devices },
    performance: { now: () => now },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  }
  for (const [name, value] of Object.entries(globals)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, name, prev)
      else delete globalThis[name]
    })
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const hooks = {
    catalog: async () => ({ find: () => [] }),
    vision: t.mock.fn(overrides.vision ?? (async () => ({ objects: [] }))),
    stopEngine: t.mock.fn(),
    onCapture: t.mock.fn(),
    onFallback: t.mock.fn(),
  }
  const scanner = createScanner(hooks)
  t.after(() => scanner.stop())
  async function advance(ms, brightness = tone) {
    tone = brightness
    now += ms
    t.mock.timers.tick(ms)
    await new Promise(setImmediate)
  }
  return { scanner, el, stream, track, devices, hooks, advance }
}

for (const exit of ['close', 'escape', 'background', 'pagehide', 'ended', 'freeze']) {
  test('live camera releases the stream on ' + exit, async (t) => {
    const { scanner, el, stream, track, devices, hooks } = fixture(t)
    assert.equal(devices.getUserMedia.mock.callCount(), 0)
    await scanner.start()
    assert.equal(el('feed').srcObject, stream)
    assert.equal(el('freeze').disabled, false)
    switch (exit) {
      case 'close':
        el('stop-camera').onclick()
        break
      case 'escape':
        el('scanner').oncancel(new Event('cancel'))
        break
      case 'background':
        document.hidden = true
        document.dispatchEvent(new Event('visibilitychange'))
        document.hidden = false
        document.dispatchEvent(new Event('visibilitychange'))
        break
      case 'pagehide':
        window.dispatchEvent(new Event('pagehide'))
        break
      case 'ended':
        track.dispatchEvent(new Event('ended'))
        break
      case 'freeze':
        el('freeze').onclick()
        break
    }
    assert.equal(scanner.active, false)
    assert.equal(el('feed').srcObject, null)
    assert.equal(el('scanner').open, false)
    assert.equal(track.stop.mock.callCount(), 1)
    assert.equal(devices.getUserMedia.mock.callCount(), 1)
    assert.equal(hooks.onFallback.mock.callCount(), Number(exit === 'ended'))
    assert.equal(hooks.onCapture.mock.callCount(), Number(exit === 'freeze'))
    if (exit === 'freeze') {
      const { img } = hooks.onCapture.mock.calls[0].arguments[0]
      assert.equal(img.height, 1280)
      assert.equal(img.width, Math.round((1280 * 390) / 844))
    }
  })
}

test('denied access returns to the photo option without opening the feed', async (t) => {
  const { scanner, hooks, el } = fixture(t, {
    camera: async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    },
  })
  await scanner.start()
  assert.equal(scanner.active, false)
  assert.equal(el('feed').srcObject, null)
  assert.match(hooks.onFallback.mock.calls[0].arguments[0], /choose a photo/i)
})

test('one inference at a time, discard stale results, allow tagging an empty frame', async (t) => {
  let resolve
  const { scanner, el, hooks, advance } = fixture(t, {
    vision: () =>
      new Promise((r) => {
        resolve = r
      }),
  })
  await scanner.start()
  await advance(300)
  assert.equal(hooks.vision.mock.callCount(), 1)
  await advance(165, 190)
  await advance(500)
  assert.equal(hooks.vision.mock.callCount(), 1)
  resolve({ objects: [{ kind: 'sofa' }] })
  await advance(0)
  assert.equal(el('detected').children.length, 0)
  await advance(500)
  assert.equal(hooks.vision.mock.callCount(), 2)
  const empty = { objects: [] }
  resolve(empty)
  await advance(0)
  assert.match(el('scan-hint').textContent, /No clear matches/)
  el('freeze').onclick()
  assert.equal(hooks.onCapture.mock.calls[0].arguments[0].result, empty)
})

test('closing during detection cancels the worker and ignores a late response', async (t) => {
  let resolve
  const { scanner, el, hooks, advance } = fixture(t, {
    vision: () =>
      new Promise((r) => {
        resolve = r
      }),
  })
  await scanner.start()
  await advance(300)
  scanner.stop()
  assert.equal(hooks.stopEngine.mock.callCount(), 1)
  resolve({ objects: [] })
  await advance(1000)
  assert.equal(hooks.vision.mock.callCount(), 1)
  assert.equal(hooks.onCapture.mock.callCount(), 0)
  assert.equal(el('detected').children.length, 0)
})
