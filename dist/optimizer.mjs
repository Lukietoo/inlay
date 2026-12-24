// Exact multiple-choice knapsack. All money is in integer US cents.
// Each included piece has its own group, even for two identical chairs.
export function roomFrontier(groups) {
  let plans = [{ total: 0, score: 0, picks: [] }]
  let combinations = groups.length ? 1 : 0
  const missing = []
  const rows = groups.map((group, index) => {
    const valid = group.filter(
      (p) => !p.sold && Number.isSafeInteger(p.price) && p.price > 0 && Number.isFinite(p.sim),
    )
    combinations *= valid.length
    if (!valid.length) missing.push(index)
    return valid
  })
  if (!combinations) return { plans: [], combinations, missing }
  for (const row of rows) {
    const next = []
    for (const plan of plans)
      for (const offer of row) {
        const total = plan.total + offer.price
        if (!Number.isSafeInteger(total)) throw RangeError('Invalid room total')
        next.push({ total, score: plan.score + offer.sim, picks: [...plan.picks, offer] })
      }
    // A cheaper partial room with equal or better similarity can accept
    // every remaining offer a dominated room can. Discard the latter.
    next.sort((a, b) => a.total - b.total || b.score - a.score)
    plans = []
    let best = -Infinity
    for (const option of next)
      if (option.score > best) {
        best = option.score
        plans.push(option)
      }
  }
  return { plans, combinations, missing }
}

// The most visually similar affordable plan is the rightmost feasible point.
export function fitBudget({ plans }, limit) {
  if (!Number.isSafeInteger(limit) || limit < 0) return null
  let lo = 0,
    hi = plans.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (plans[mid].total <= limit) lo = mid + 1
    else hi = mid
  }
  return lo ? plans[lo - 1] : null
}

export function parseBudget(text) {
  const match = /^\$?((?:\d{1,3}(?:,\d{3})+)|\d+)(?:\.(\d{0,2}))?$/.exec(text.trim())
  if (!match) return null
  const cents = Number(match[1].replaceAll(',', '')) * 100 + Number((match[2] || '').padEnd(2, '0'))
  return Number.isSafeInteger(cents) && cents <= 99999999 ? cents : null
}

export function planRoom(book, items, mask = 0) {
  const indices = items.flatMap((_, i) => (mask & (1 << i) ? [] : [i]))
  const groups = indices.map((i) => {
    const { kind, feature, locked, offer } = items[i]
    if (!locked || !offer) return book.find(kind, feature, 'similar')
    // A locked piece has one choice. A constant score cannot change the ranking.
    return [{ ...book.current(offer), sim: offer.sim ?? 0 }]
  })
  const locked = indices.filter((i) => items[i].locked && items[i].offer)
  const lockedTotal = groups.reduce(
    (sum, [p], k) => sum + (locked.includes(indices[k]) && !p.sold ? p.price : 0),
    0,
  )
  return { ...roomFrontier(groups), indices, locked, lockedTotal }
}

export function studyFeature({ tone, vector }) {
  return { tone, vector: Int8Array.from(atob(vector), (ch) => ch.charCodeAt(0)) }
}
