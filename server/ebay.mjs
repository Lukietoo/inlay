// Optional US eBay Browse provider. The private OAuth token lives only in this closure.
import { names } from '../dist/market.mjs'
const scope = 'https://api.ebay.com/oauth/api_scope'
const unwanted =
  /\b(covers?|slipcovers?|parts?|replacement|protectors?|legs?|plans?|dollhouse|miniatures?|samples?|swatches?|hardware|repair|accessories|bulbs?|shades?|brackets?|pads?|drawers? only)\b/i
const hints = {
  sofa: 'full size sofa',
  coffee: 'coffee table',
  bed: 'queen platform bed frame',
  rug: 'area rug 5x7',
  office: 'office chair',
  throw: 'throw blanket',
}
const extra = {
  sofa: /\b(chair|table|pillow|pet|dog|cat|ottoman|cushion|inflatable)\b/i,
  bed: /\b(headboard only|twin|king|sheets?|dog|pet|duvet|riser)\b/i,
  desk: /\b(mat|organizer|chair|calendar|lamp|treadmill)\b/i,
  rug: /\b(doormat|runner|bath mat)\b/i,
}
export function parseListings(kind, items = []) {
  if (!Object.hasOwn(names, kind)) return []
  return items
    .flatMap((item) => {
      let url
      try {
        url = new URL(item.itemWebUrl)
      } catch {
        return []
      }
      const name = item.title || ''
      const price = Math.round(100 * Number(item.price?.value))
      if (
        url.protocol !== 'https:' ||
        !['www.ebay.com', 'ebay.com'].includes(url.hostname) ||
        !url.pathname.startsWith('/itm/')
      )
        return []
      if (
        !name ||
        unwanted.test(name) ||
        extra[kind]?.test(name) ||
        !item.buyingOptions?.includes('FIXED_PRICE') ||
        item.price?.currency !== 'USD' ||
        !Number.isSafeInteger(price) ||
        price <= 0
      )
        return []
      const charge = item.shippingOptions?.find((o) => o.shippingCost?.currency === 'USD')?.shippingCost
        ?.value
      const shipping = charge != null ? Math.round(Number(charge) * 100) : null
      const photo = String(item.image?.imageUrl || '')
      return [
        {
          id: 'ebay-' + item.itemId,
          name,
          price,
          kind,
          shop: 'eBay',
          marketplace: true,
          live: true,
          url: url.href,
          variant:
            shipping === 0
              ? 'Free shipping shown'
              : shipping > 0
                ? 'Shipping $' + (shipping / 100).toFixed(2)
                : 'Shipping varies',
          photo: /^https:\/\/i\.ebayimg\.com\//.test(photo) ? photo : '',
        },
      ]
    })
    .sort((a, b) => a.price - b.price)
    .slice(0, 3)
}
export function ebayProvider(env, request = fetch) {
  const app = env.EBAY_CLIENT_ID,
    secret = env.EBAY_CLIENT_SECRET
  if (!app || !secret) return null
  let token,
    expires = 0,
    authPromise
  const results = new Map()
  async function authenticate() {
    if (token && Date.now() < expires) return token
    if (!authPromise)
      authPromise = (async () => {
        const res = await request('https://api.ebay.com/identity/v1/oauth2/token', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
          headers: {
            Authorization: 'Basic ' + Buffer.from(app + ':' + secret).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ grant_type: 'client_credentials', scope }),
        })
        if (!res.ok) throw Error('eBay authorization unavailable')
        const data = await res.json()
        if (!data.access_token) throw Error('No access token')
        expires = Date.now() + Math.max(0, Number(data.expires_in) - 90) * 1000
        token = data.access_token
        return token
      })().finally(() => {
        authPromise = null
      })
    return authPromise
  }
  return async (kind) => {
    if (!Object.hasOwn(names, kind)) return []
    const saved = results.get(kind)
    if (saved && saved.until > Date.now()) return saved.rows
    const url = new URL('https://api.ebay.com/buy/browse/v1/item_summary/search')
    url.search = new URLSearchParams({
      q: hints[kind] || names[kind],
      limit: '40',
      sort: 'price',
      filter: 'buyingOptions:{FIXED_PRICE},conditions:{NEW},itemLocationCountry:US',
    }).toString()
    const response = await request(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(6500),
      headers: { Authorization: 'Bearer ' + (await authenticate()), 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
    })
    if (response.status === 401) expires = 0
    if (!response.ok) throw Error('Listings are unavailable')
    const rows = parseListings(kind, (await response.json()).itemSummaries)
    results.set(kind, { rows, until: Date.now() + 180000 })
    return rows
  }
}
