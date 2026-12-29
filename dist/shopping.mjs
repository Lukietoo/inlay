import { names, storeLink } from './market.mjs'

// A shared list travels inside its own link, after the #, so it needs no server.
// It carries product choices, quantities and dated prices. Photos stay behind.
const version = '1',
  maxRows = 40,
  minute = 60000
export const maxQuantity = 99

export const snapshotTime = (date) => Date.parse(date + 'T12:00:00Z')
export const offerKey = (offer) => (offer.host || offer.shop) + '/' + offer.id

// Keep the room estimate aligned with known store stock and prices. Retain an
// unavailable selection (including its lock) so the list can explain it and
// a later refresh can restore it, but never count its old price as available.
export function refreshRoomPrices(items, catalog) {
  let changed = false
  for (const item of items) {
    const old = item.offer
    if (!old) continue
    const now = catalog.current(old)
    if (!now) continue
    const price = now.sold ? null : now.price / 100
    if (
      item[1] === price &&
      now.live === old.live &&
      now.sold === old.sold &&
      now.price === old.price &&
      now.checked === old.checked
    ) continue
    item.offer = now
    item[1] = price
    changed = true
  }
  return changed
}

// Identical products become one row. "extra" holds what the shopper added or
// removed on top of the number of tagged pieces.
export function listRows(items, mask, date, extra = new Map()) {
  const rows = new Map()
  let unpriced = 0
  items.forEach((item, i) => {
    if (mask & (1 << i)) return
    const { offer } = item
    if (!offer) return unpriced++
    const key = offerKey(offer)
    if (rows.has(key)) rows.get(key).tagged++
    else {
      // A marketplace listing has no recorded check, so its price has no date.
      const time = offer.checked ?? (offer.marketplace ? null : snapshotTime(date))
      rows.set(key, {
        key, kind: item.kind, tagged: 1, offer, price: offer.price, time,
        ...(offer.sold ? { status: 'gone' } : {}),
      })
    }
  })
  for (const row of rows.values()) row.quantity = limitQuantity(row.tagged + (extra.get(row.key) || 0))
  return { rows: [...rows.values()], unpriced }
}
export const limitQuantity = (n) => Math.min(maxQuantity, Math.max(1, n))

// Compare a chosen price with what the catalog knows now. "was" is set when the
// price is no longer the one the shopper chose or shared.
export function checkRow(row, catalog) {
  const now = catalog.current(row.offer)
  // A saved catalog price cannot prove a shared out-of-stock item is back.
  if (row.status === 'gone' && !now.live) return { ...row, offer: now }
  // Listings outside the catalog come back unchanged and cannot be checked.
  if (now === row.offer && !now.live && !now.sold && now.tile === undefined) return { ...row, status: 'unknown' }
  if (now.marketplace) return { ...row, status: 'unknown' }
  if (now.sold) return { ...row, offer: now, status: 'gone' }
  const time = now.checked ?? snapshotTime(catalog.date)
  // When a store cannot be reached, the more recent of the two prices wins.
  if (!now.live && row.time > time) return { ...row, offer: { ...now, price: row.price }, status: 'saved' }
  const next = { ...row, offer: now, price: now.price, time, status: now.live ? 'live' : 'saved' }
  if (now.price !== row.price) next.was = row.price
  return next
}

export function listTotal(rows) {
  const counted = rows.filter((r) => r.status !== 'gone')
  return {
    cents: counted.reduce((sum, r) => sum + r.price * r.quantity, 0),
    pieces: counted.reduce((sum, r) => sum + r.quantity, 0),
    gone: rows.length - counted.length,
  }
}

export const canShare = (row) => !!storeLink(row.offer.host, row.offer.url, row.offer.id)
export function sharedList(rows) {
  const included = rows.filter(canShare)
  return { code: encodeRows(included), ...listTotal(included) }
}
export function encodeList(rows) {
  return encodeRows(rows.filter(canShare))
}
function encodeRows(rows) {
  const parts = rows.map(({ kind, offer, price, quantity, time, status }) => {
    const slug = new URL(offer.url).pathname.slice('/products/'.length).replaceAll('~', '%7E')
    const checked = Math.floor(time / minute).toString(36)
    // Older readers skip a marked count rather than adding unavailable stock.
    const count = status === 'gone' ? 'g' + quantity : quantity
    return [kind, offer.host, offer.id, price.toString(36), count, checked, slug].join('_')
  })
  return [version, ...parts].join('~')
}

const base36 = (text) => (/^[0-9a-z]{1,8}$/.test(text) ? parseInt(text, 36) : NaN)
function readable(slug) {
  try {
    slug = decodeURIComponent(slug)
  } catch {
    // Keep the raw text of a badly encoded name.
  }
  const words = slug.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
// Links can be cut short or edited. Every field is checked, and storeLink only
// accepts product pages at the stores in the catalog.
export function decodeList(text, now = Date.now()) {
  // Some apps escape the separators when they forward a link.
  const [mark, ...parts] = text.replace(/%7E/gi, '~').replace(/%5F/gi, '_').split('~')
  if (mark !== version || !parts.length) return null
  const rows = new Map()
  for (const part of parts.slice(0, maxRows)) {
    const [kind, host = '', id = '', cents = '', count = '', checked = '', ...rest] = part.split('_')
    const slug = rest.join('_'),
      price = base36(cents),
      gone = count.startsWith('g'),
      quantity = /^g?\d{1,2}$/.test(count) ? Number(gone ? count.slice(1) : count) : 0,
      time = base36(checked) * minute
    const url = slug && storeLink(host, 'https://' + host + '/products/' + slug, id)
    if (!url || !Object.hasOwn(names, kind) || !(price > 0) || !quantity || !(time > 0)) continue
    const offer = { kind, host, id, price, url, shop: host.replace(/^www\./, ''), name: readable(slug), variant: '' }
    const key = offerKey(offer)
    if (!rows.has(key)) rows.set(key, {
      key, kind, tagged: 0, offer, price, quantity, time: Math.min(time, now),
      ...(gone ? { status: 'gone' } : {}),
    })
  }
  return rows.size ? { rows: [...rows.values()], missing: parts.length - rows.size } : null
}
export function listFromHash(hash) {
  return hash.startsWith('#list=') ? hash.slice('#list='.length) : null
}
