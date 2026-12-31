import { names } from './market.mjs'
import {
  listRows,
  checkRow,
  listTotal,
  limitQuantity,
  maxQuantity,
  canShare,
  sharedList,
  decodeList,
} from './shopping.mjs'

const el = (id) => document.getElementById(id)
const money = (cents) =>
  '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })
const day = (time) =>
  new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')

function status(row) {
  if (row.status === 'gone') return row.offer.sold ? 'Unavailable at the store' : 'Unavailable when shared'
  if (row.status === 'live')
    return 'In stock · Checked ' + (Date.now() - row.time < 10 * 60000 ? 'just now' : day(row.time))
  if (row.time == null) return 'Not checked again'
  const reason = { saved: ' · Store not reached', unknown: ' · Not checked again' }[row.status] || ''
  return 'Price from ' + day(row.time) + reason
}
function add(parent, tag, text = '', cls = '') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = cls
  parent.append(node)
  return node
}

// One dialog shows either the current room's list or one opened from a link.
export function createList({ catalog, thumbnail, refreshed, closed }) {
  const panel = el('list'),
    body = el('list-items'),
    share = el('share-list'),
    field = el('list-link')
  const native = !!navigator.share && matchMedia('(pointer: coarse)').matches
  const label = native ? 'Share list' : 'Copy link'
  let session, resetLabel

  function totals() {
    const { rows, notes } = session
    const { cents, pieces, gone } = listTotal(rows)
    el('list-total').textContent = pieces ? money(cents) : '—'
    el('list-count').textContent = plural(pieces, 'piece') + ' · Before tax and shipping'
    const outside = rows.filter((r) => !canShare(r)).length
    el('list-note').textContent = [
      gone && plural(gone, 'unavailable product') + ' not counted.',
      ...notes,
      outside && plural(outside, 'eBay listing') + ' will not be in the shared link.',
    ]
      .filter(Boolean)
      .join(' ')
    share.disabled = outside === rows.length
    // The link describes the list as it was. Any change makes it out of date.
    field.hidden = true
  }
  function drawRow(row) {
    const card = add(body, 'li', '', 'list-row')
    card.classList.toggle('gone', row.status === 'gone')
    const link = add(card, 'a')
    link.href = row.offer.url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    if (Number.isInteger(row.offer.tile)) {
      const cv = add(link, 'canvas')
      cv.width = cv.height = 128
      cv.setAttribute('aria-hidden', 'true')
      thumbnail(cv, row.offer.tile)
    }
    const copy = add(link, 'div', '', 'copy')
    add(copy, 'span', names[row.kind] + ' · ' + row.offer.shop, 'shop')
    add(copy, 'strong', row.offer.name)
    if (row.offer.variant) add(copy, 'span', row.offer.variant, 'variant')
    add(copy, 'span', status(row), 'checked')
    if (row.was) add(copy, 'span', 'Was ' + money(row.was), 'was')
    const side = add(card, 'div', '', 'list-side')
    const price = add(side, 'strong')
    const stepper = add(side, 'div', '', 'stepper')
    stepper.setAttribute('role', 'group')
    stepper.setAttribute('aria-label', 'Quantity of ' + row.offer.name)
    const less = add(stepper, 'button', '−'),
      count = add(stepper, 'output'),
      more = add(stepper, 'button', '+')
    less.setAttribute('aria-label', 'One fewer ' + row.offer.name)
    more.setAttribute('aria-label', 'One more ' + row.offer.name)
    const show = () => {
      count.textContent = row.quantity
      price.textContent = money(row.price * row.quantity)
      less.disabled = row.quantity <= 1
      more.disabled = row.quantity >= maxQuantity
    }
    const step = (by) => {
      row.quantity = limitQuantity(row.quantity + by)
      session.extra?.set(row.key, row.quantity - row.tagged)
      show()
      totals()
    }
    less.onclick = () => step(-1)
    more.onclick = () => step(1)
    show()
  }
  function draw() {
    const top = panel.scrollTop
    body.replaceChildren()
    session.rows.forEach(drawRow)
    totals()
    panel.scrollTop = top
  }
  async function check(s, data) {
    if (s !== session || !s.rows.length) return
    const state = el('list-state')
    state.textContent = 'Checking stores…'
    await data.refresh(s.rows.map((r) => r.kind))
    if (s !== session) return
    // Quantities may have changed while the stores answered.
    s.rows = s.rows.map((r) => checkRow(r, data))
    if (s.extra) refreshed(data)
    draw()
    const reached = s.rows.filter((r) => r.status === 'live' || r.offer.sold).length
    state.textContent =
      reached === s.rows.length
        ? 'Prices and availability checked just now'
        : reached
          ? reached + ' of ' + plural(s.rows.length, 'product') + ' checked just now'
          : 'Stores could not be reached. Showing saved prices.'
  }
  function show(s, title) {
    session = s
    clearTimeout(resetLabel)
    share.textContent = label
    el('list-title').textContent = title
    el('list-state').textContent = ''
    el('list-footer').hidden = !s.rows.length
    el('list-empty').hidden = !!s.rows.length
    if (!panel.open) panel.showModal()
    draw()
    panel.scrollTop = 0
  }
  function openRoom(room, mask, extra, data) {
    const { rows, unpriced } = listRows(room.items, mask, data.date, extra)
    const notes = unpriced ? [plural(unpriced, 'piece') + ' without a store product not listed.'] : []
    el('list-empty').textContent = 'No store products yet. Tap a price and choose a product to add it here.'
    const s = { rows, extra, notes }
    show(s, 'Shopping list')
    return check(s, data)
  }
  async function openShared(code) {
    const list = decodeList(code)
    el('list-empty').textContent = 'This list link is incomplete. Ask for it to be sent again.'
    const notes = list?.missing ? [plural(list.missing, 'product') + ' could not be read from the link.'] : []
    const s = { rows: list?.rows ?? [], notes, shared: true }
    show(s, 'Shared shopping list')
    if (!list) return
    try {
      const data = await catalog()
      if (s !== session) return
      // Fill in names and pictures before the stores answer.
      s.rows = s.rows.map((r) => {
        const { price, live, sold, ...known } = data.current(r.offer)
        return { ...r, offer: { ...known, price: r.price } }
      })
      draw()
      await check(s, data)
    } catch {
      if (s === session) el('list-state').textContent = 'Could not load the catalog. Showing the shared prices.'
    }
  }
  function close() {
    if (!session) return
    const { shared } = session
    session = null
    panel.close()
    closed(shared)
  }
  share.onclick = async () => {
    const { code, cents, pieces } = sharedList(session.rows)
    const url = location.origin + location.pathname + '#list=' + code
    if (native) {
      try {
        const text = plural(pieces, 'piece') + ', ' + money(cents) + ' before tax and shipping'
        await navigator.share({ title: 'Inlay shopping list', text, url })
        return
      } catch (error) {
        if (error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      share.textContent = 'Link copied'
      clearTimeout(resetLabel)
      resetLabel = setTimeout(() => (share.textContent = label), 2500)
    } catch {
      // Without clipboard access, leave the link ready to copy by hand.
      field.value = url
      field.hidden = false
      field.focus()
      field.select()
    }
  }
  panel.querySelector('.x').onclick = close
  panel.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  panel.onclick = (e) => {
    if (e.target !== panel) return
    const b = panel.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close()
  }
  return {
    openRoom,
    openShared,
    get active() {
      return !!session
    },
  }
}
