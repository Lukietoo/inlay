// Select once at startup. Rotating a phone must not replace an active camera
// or a shopper's results with a different experience.
export function useScanner({ search, width, height, touch }) {
  if (new URLSearchParams(search).get('scan') === '1') return true
  return width <= 767 || (width <= 1024 && (height <= 520 || touch))
}

export function resultSummary(items, mask) {
  const priced = items.filter((p, i) => p[1] != null && !(mask & (1 << i)))
  const count = items.length
  const subtotal = priced.reduce((sum, p) => sum + Math.round(p[1] * 100), 0)
  return {
    count: count === 0 ? 'No tags yet' : count === 1 ? '1 piece' : count + ' pieces',
    price: priced.length ? subtotal / 100 : null,
    label: !priced.length
      ? 'Estimated total'
      : priced.length !== count
        ? priced.length + ' included'
        : priced.some((p) => !p.offer?.live)
          ? 'Est. · Saved prices'
          : 'Estimated total',
  }
}

export function setupMobile(el, dismissItem) {
  document.documentElement.classList.add('scan-only')
  document.title = 'Inlay — Scan a room'
  el('studio').setAttribute('aria-label', 'Inlay furniture scanner')
  el('instructions').textContent =
    'Open the camera or select a photo. Tap a price to compare products. Use Add tag to identify missed furniture.'
  el('start').hidden = true
  el('budget').hidden = true
  el('imports').hidden = true
  el('shopping').hidden = true
  el('demo').remove()
  el('choice').hidden = true
  el('sources').prepend(el('failure'), el('open-camera'), el('openPhoto'), el('fileInput'))
  el('scan-home').hidden = false
  el('picker').setAttribute('aria-label', 'Finding matches')
  el('picker').querySelector('.x').setAttribute('aria-label', 'Cancel scan')
  el('open-camera').setAttribute('aria-haspopup', 'dialog')
  document.querySelector('meta[name="theme-color"]').content = '#151311'
  // Keep the product list scrollable. Only the handle area dismisses the sheet.
  const grip = el('crop')
  grip.append(el('inspection').querySelector('.x'))
  let origin
  grip.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || e.target.closest('button')) return
    grip.setPointerCapture(e.pointerId)
    origin = e.clientY
  }
  grip.onpointercancel = () => {
    origin = null
  }
  grip.onpointerup = (e) => {
    if (origin != null && e.isPrimary && e.clientY - origin > 60) dismissItem()
    origin = null
  }
  import('./chair.mjs').then(({ drawChair }) => drawChair(el('chair'))).catch(() => {})
}
