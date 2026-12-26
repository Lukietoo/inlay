import { similarity } from './features.mjs'
export const names = {
  chair: 'Accent chair',
  rug: 'Area rug',
  bed: 'Queen bed',
  bench: 'Bench',
  shelf: 'Bookcase',
  cabinet: 'Cabinet',
  coffee: 'Coffee table',
  desk: 'Desk',
  table: 'Dining table',
  dresser: 'Dresser',
  floor: 'Floor lamp',
  mirror: 'Mirror',
  night: 'Nightstand',
  office: 'Office chair',
  ottoman: 'Ottoman',
  pendant: 'Pendant light',
  sofa: 'Sofa',
  stool: 'Stool',
  lamp: 'Table lamp',
  throw: 'Throw blanket',
  pillow: 'Pillow',
  vase: 'Vase',
  art: 'Wall art',
}
export const sceneTypes = [
  ['chair', 'art', 'sofa', 'floor', 'coffee', 'rug'],
  ['vase', 'office', 'art', 'lamp', 'desk', 'rug'],
  ['pendant', 'night', 'bed', 'throw', 'bench', 'rug'],
]
const shops = new Set([
  'sabai.design',
  'www.albanypark.com',
  'www.luluandgeorgia.com',
  'www.modway.com',
  'www.songmics.com',
  'www.yaheetech.shop',
  'nathanjames.com',
  'walkeredison.com',
  'boutiquerugs.com',
  'www.schoolhouse.com',
  'www.brooklinen.com',
  'www.umbra.com',
])
const query =
  'query Refresh($ids:[ID!]!) @inContext(country:US) { nodes(ids:$ids){ ... on ProductVariant {id title availableForSale price{amount currencyCode} product{title onlineStoreUrl} } } }'
export function storeLink(host, source, id) {
  if (!shops.has(host) || !/^\d+$/.test(id)) return ''
  try {
    const u = new URL(source)
    if (
      u.protocol !== 'https:' ||
      u.hostname.replace(/^www\./, '') !== host.replace(/^www\./, '') ||
      !u.pathname.startsWith('/products/')
    )
      return ''
    return u.origin + u.pathname + '?variant=' + id
  } catch {
    return ''
  }
}
export const compare = (a, b) => a.price - b.price || b.sim - a.sim
const shortlist = 6
// Every available listing of one kind, closest first, with one variant each.
function rankListings(rows, kind, feature) {
  const unique = new Set()
  return rows
    .filter((i) => i.kind === kind && i.url && !i.sold)
    .map((i) => ({ ...i, sim: similarity(feature, i) }))
    .sort((a, b) => b.sim - a.sim || compare(a, b))
    .filter((v) => {
      const key = v.host + v.url.split('?')[0]
      if (unique.has(key)) return false
      unique.add(key)
      return true
    })
}
// The budget can also use listings past the shortlist, marked as far. Each one
// is cheaper than everything closer, so no other listing could improve a plan.
export function selectOptions(rows, kind, feature) {
  let lowest = Infinity
  return rankListings(rows, kind, feature).flatMap((p, i) => {
    const cheaper = p.price < lowest
    lowest = Math.min(lowest, p.price)
    if (i < shortlist) return [p]
    return cheaper ? [{ ...p, far: true }] : []
  })
}
// A chosen product stays in the list even when the budget found it further away.
export function selectMatches(rows, kind, feature, sort = 'similar', chosen = null) {
  const ranked = rankListings(rows, kind, feature)
  const close = ranked.slice(0, shortlist)
  const kept = chosen && ranked.indexOf(ranked.find((p) => p.id === chosen.id && p.host === chosen.host))
  if (kept >= shortlist) close.push(ranked[kept])
  // Keep confirmed offers and older prices distinct. Never present a stale
  // price as the best currently available offer.
  const live = close.filter((i) => i.live),
    older = close.filter((i) => !i.live)
  if (sort === 'price') {
    live.sort(compare)
    older.sort(compare)
  }
  return [...live, ...older]
}
export function updatePrices(rows, nodes, now) {
  if (!Array.isArray(nodes) || nodes.length !== rows.length) throw Error('Incomplete storefront reply')
  return rows.map((p, i) => {
    const n = nodes[i]
    if (n === null || n?.availableForSale === false) return { ...p, live: false, sold: true }
    const cents = Math.round(Number(n?.price?.amount) * 100)
    const url = storeLink(p.host, n?.product?.onlineStoreUrl, p.id)
    if (
      n?.id !== 'gid://shopify/ProductVariant/' + p.id ||
      n?.availableForSale !== true ||
      !url ||
      !Number.isSafeInteger(cents) ||
      cents <= 0 ||
      n?.price?.currencyCode !== 'USD'
    )
      return { ...p, sold: true, live: false }
    return {
      ...p,
      url,
      price: cents,
      name: n.product.title,
      variant: n.title === 'Default Title' ? '' : n.title,
      live: true,
      sold: false,
      checked: now,
    }
  })
}
export function createCatalog(data, fetcher = fetch) {
  const byShop = new Map(),
    requests = new Map(),
    checked = new Map()
  for (const [tile, source] of data.items.entries()) {
    const url = storeLink(source.host, source.url, source.id)
    if (!url || !names[source.kind] || !Number.isSafeInteger(source.price) || source.price <= 0) continue
    const p = {
      ...source,
      tile,
      url,
      live: false,
      vector: new Int8Array(Uint8Array.from(atob(source.vector), (c) => c.charCodeAt(0)).buffer),
    }
    if (!byShop.has(p.host)) byShop.set(p.host, [])
    byShop.get(p.host).push(p)
  }
  async function refresh(host) {
    if (requests.has(host)) return requests.get(host)
    if (Date.now() - (checked.get(host) || 0) < 5 * 60 * 1000) return
    const rows = byShop.get(host)
    const task = (async () => {
      const aborter = new AbortController(),
        timer = setTimeout(() => aborter.abort(), 5800)
      try {
        // Send only public variant IDs. All crops and features stay local.
        const ids = rows.map((p) => 'gid://shopify/ProductVariant/' + p.id)
        const res = await fetcher('https://' + host + '/api/2026-10/graphql.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, variables: { ids } }),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: aborter.signal,
        })
        if (!res.ok) throw Error('Store offline')
        const result = await res.json()
        if (result.errors?.length) throw Error('Storefront unavailable')
        const now = Date.now()
        byShop.set(host, updatePrices(rows, result.data?.nodes, now))
        checked.set(host, now)
      } catch {
        byShop.set(
          host,
          rows.map((i) => ({ ...i, live: false })),
        )
        checked.set(host, Date.now() - 275000)
      } finally {
        clearTimeout(timer)
      }
    })()
    requests.set(host, task)
    try {
      await task
    } finally {
      requests.delete(host)
    }
  }
  return {
    date: data.date,
    // The latest price and stock for one saved choice. Listings from outside
    // the catalog cannot be refreshed and come back as they were chosen.
    current: (offer) => byShop.get(offer.host)?.find((p) => p.id === offer.id) ?? offer,
    find: (kind, feature, sort, chosen) =>
      selectMatches([...byShop.values()].flat(), kind, feature, sort, chosen),
    options: (kind, feature) => selectOptions([...byShop.values()].flat(), kind, feature),
    refresh: (kinds) =>
      Promise.all(
        [...byShop].filter(([, v]) => v.some((p) => kinds.includes(p.kind))).map(([host]) => refresh(host)),
      ),
  }
}
export function marketURL(provider, kind, feature) {
  const [r, g, b] = feature?.tone || [160, 160, 160]
  const tone =
    Math.max(r, g, b) - Math.min(r, g, b) < 18
      ? g < 65
        ? 'black'
        : g > 196
          ? 'white'
          : 'gray'
      : r > g && g > b
        ? r < 160
          ? 'brown'
          : 'beige'
        : b > r && b > g
          ? 'blue'
          : g > r && g > b
            ? 'green'
            : ''
  const q = encodeURIComponent((tone + ' ' + names[kind] + (kind === 'rug' ? ' 5x7' : '')).trim())
  return provider === 'eBay'
    ? 'https://www.ebay.com/sch/i.html?_nkw=' + q + '&LH_BIN=1&_sop=15'
    : 'https://www.amazon.com/s?k=' + q + '&s=price-asc-rank'
}
