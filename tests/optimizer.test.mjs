import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createCatalog, sceneTypes } from '../dist/market.mjs'
import { similarity } from '../dist/features.mjs'
import { roomFrontier, fitBudget, parseBudget, planRoom, studyFeature } from '../dist/optimizer.mjs'
const read = (name) => JSON.parse(fs.readFileSync(new URL('../dist/' + name + '.json', import.meta.url)))
const book = createCatalog(read('catalog'))
const studies = read('studies').map((row, r) =>
  row.map((v, i) => ({ feature: studyFeature(v), kind: sceneTypes[r][i] })),
)

// Score the raw catalog without the ranking code under test.
function listings(kind, feature) {
  const best = new Map()
  for (const p of read('catalog').items.filter((p) => p.kind === kind)) {
    const key = p.host + p.url.split('?')[0]
    const sim = similarity(feature, studyFeature(p))
    if (!best.has(key) || sim > best.get(key).sim) best.set(key, { price: p.price, sim })
  }
  return [...best.values()]
}

test('parse USD cents exactly and reject bad groupings and fractional cents', () => {
  for (const [value, cents] of [
    [' $1,500.08 ', 150008],
    ['0.1', 10],
    ['999999.99', 99999999],
    ['0', 0],
  ])
    assert.equal(parseBudget(value), cents)
  for (const v of ['-500', '', '1e3', '16.123', '1,5', 'NaN', '$', '1000000'])
    assert.equal(parseBudget(v), null)
})

test('missing, sold, free, invalid and empty groups cannot make a cheap plan', () => {
  const f = roomFrontier([
    [{ price: 1, sim: 1 }],
    [
      { price: 0, sim: 1 },
      { price: 1, sim: 0, sold: true },
      { price: 25, sim: NaN },
    ],
  ])
  assert.deepEqual(f.missing, [1])
  assert.equal(fitBudget(f, 1000), null)
  assert.equal(fitBudget(roomFrontier([]), 1000), null)
})

test('identical pieces require two units and equal scores favor the cheaper choice', () => {
  const group = [
    { price: 100, sim: 0.6 },
    { price: 200, sim: 0.6 },
    { price: 301, sim: 0.88 },
  ]
  const f = roomFrontier([group, group])
  assert.equal(fitBudget(f, 199), null)
  assert.equal(fitBudget(f, 400).total, 200)
  assert.equal(fitBudget(f, 401).picks.length, 2)
  assert.equal(fitBudget(f, 402).total, 401)
  assert.equal(fitBudget(f, 602).total, 602)
})

test('a tighter budget can require changing the earlier choice in a room', () => {
  const f = roomFrontier([
    [
      { price: 10, sim: 0.9 },
      { price: 1, sim: 0.8 },
    ],
    [
      { price: 9, sim: 0.99 },
      { price: 1, sim: 0.1 },
    ],
  ])
  assert.deepEqual(
    fitBudget(f, 11).picks.map((p) => p.price),
    [1, 9],
  )
  assert.deepEqual(
    fitBudget(f, 19).picks.map((p) => p.price),
    [10, 9],
  )
})

test('preserve excluded slots and charge only included pieces', () => {
  const f = planRoom(book, studies[0], 5)
  assert.deepEqual(f.indices, [1, 3, 4, 5])
  assert.equal(f.plans[0].picks.length, 4)
  assert.equal(fitBudget(planRoom(book, studies[0], 63), 150000), null)
})

test('budget options keep the closest matches and lose nothing against every listing', () => {
  const kinds = new Map(read('catalog').items.map((p) => [p.kind, p]))
  assert.equal(kinds.size, 23)
  for (const [kind, sample] of kinds) {
    const feature = studyFeature(sample)
    const options = book.options(kind, feature)
    const close = book.find(kind, feature)
    assert.deepEqual(
      options.filter((p) => !p.far).map((p) => p.id),
      close.map((p) => p.id),
    )
    // For any listing, some option costs no more and looks at least as close.
    for (const p of listings(kind, feature))
      assert.ok(options.some((o) => o.price <= p.price && o.sim >= p.sim))
  }
})

test('every sample room fits the $1,500 shown in the demo', () => {
  for (const items of studies) {
    const plan = fitBudget(planRoom(book, items), 150000)
    assert.ok(plan.total <= 150000)
    assert.equal(plan.picks.length, items.length)
  }
})

test('a product the budget chose stays in its list of matches', () => {
  let checked = 0
  for (const { kind, feature } of studies.flat())
    for (const far of book.options(kind, feature).filter((p) => p.far)) {
      const plain = book.find(kind, feature).map((p) => p.id)
      assert.ok(!plain.includes(far.id))
      const ids = book.find(kind, feature, 'similar', far).map((p) => p.id)
      assert.deepEqual(ids, [...plain, far.id])
      // A chosen product that is already close is not listed twice.
      const [first] = book.find(kind, feature)
      assert.equal(book.find(kind, feature, 'price', first).length, plain.length)
      checked++
    }
  assert.ok(checked > 0)
})

for (const [r, items] of studies.entries())
  test('room ' + (r + 1) + ' keeps a locked piece and spends the rest as well as exhaustive search', () => {
    // Lock the priciest option of the first piece and the cheapest of the last.
    const groups = items.map((i) => book.options(i.kind, i.feature))
    const byPrice = groups.map((g) => [...g].sort((a, b) => a.price - b.price))
    const last = items.length - 1
    const locks = new Map([
      [0, byPrice[0].at(-1)],
      [last, byPrice[last][0]],
    ])
    const locked = items.map((item, i) => (locks.has(i) ? { ...item, locked: true, offer: locks.get(i) } : item))
    const f = planRoom(book, locked)
    assert.deepEqual(f.locked, [0, last])
    assert.equal(f.lockedTotal, locks.get(0).price + locks.get(last).price)
    let sets = [{ total: 0, score: 0 }]
    groups.forEach((g, i) => {
      const options = locks.has(i) ? [locks.get(i)] : g
      sets = sets.flatMap((s) => options.map((p) => ({ total: s.total + p.price, score: s.score + p.sim })))
    })
    for (const limit of [50000, 100000, 150000, 250000, 500000, 1000000]) {
      const best = sets
        .filter((s) => s.total <= limit)
        .reduce((a, b) => (!a || b.score > a.score + 1e-9 ? b : a), null)
      const plan = fitBudget(f, limit)
      assert.equal(!!plan, !!best)
      if (!plan) continue
      assert.ok(plan.total <= limit && Math.abs(plan.score - best.score) < 1e-9)
      for (const [i, offer] of locks) assert.equal(plan.picks[i].id, offer.id)
      assert.equal(
        plan.picks.reduce((sum, p) => sum + p.price, 0),
        plan.total,
      )
    }
  })

test('locks follow the current store price, and a sold out lock blocks the plan', async () => {
  const data = read('catalog')
  const [a, b] = data.items.filter((p) => p.host === data.items[0].host)
  const reply = (sold) => async (url, init) =>
    Response.json({
      data: {
        nodes: JSON.parse(init.body).variables.ids.map((id) => {
          const p = [a, b].find((x) => id.endsWith('/' + x.id))
          return {
            id,
            availableForSale: !(sold && p === a),
            price: { amount: '321.09', currencyCode: 'USD' },
            title: p.variant,
            product: { title: p.name, onlineStoreUrl: p.url },
          }
        }),
      },
    })
  for (const sold of [false, true]) {
    const small = createCatalog({ ...data, items: [a, b] }, reply(sold))
    const offer = small.current({ host: a.host, id: a.id })
    const items = [{ kind: a.kind, feature: { tone: a.tone }, locked: true, offer }]
    assert.equal(planRoom(small, items).lockedTotal, a.price)
    await small.refresh([a.kind])
    const f = planRoom(small, items)
    if (sold) assert.deepEqual([f.missing, f.locked, f.lockedTotal, f.plans], [[0], [0], 0, []])
    else assert.equal(f.lockedTotal, 32109)
  }
})

test('a removed piece ignores its lock, and an outside listing can be locked', () => {
  const offer = { id: 'ebay-1', price: 4200, marketplace: true, live: true }
  const items = [{ ...studies[0][0], locked: true, offer }, studies[0][1]]
  assert.equal(planRoom(book, items).lockedTotal, 4200)
  assert.equal(planRoom(book, items).plans[0].picks[0].id, 'ebay-1')
  assert.deepEqual(planRoom(book, items, 1).locked, [])
})

for (const [r, items] of studies.entries())
  test('room ' + (r + 1) + ' matches exhaustive search at every cost boundary', () => {
    const groups = items.map((i) => book.options(i.kind, i.feature))
    const f = planRoom(book, items)
    // Independent exhaustive oracle. Never prune the partial room during the search.
    const all = []
    function visit(index, total, score) {
      if (index === groups.length) {
        all.push({ total, score })
        return
      }
      for (const p of groups[index]) visit(index + 1, total + p.price, score + p.sim)
    }
    visit(0, 0, 0)
    assert.equal(all.length, f.combinations)
    all.sort((a, b) => a.total - b.total || b.score - a.score)
    let best = null
    assert.equal(fitBudget(f, all[0].total - 1), null)
    for (const v of all) {
      if (!best || best.score < v.score) best = v
      const plan = fitBudget(f, v.total)
      assert.equal(plan.total, best.total)
      assert.equal(plan.score, best.score)
    }
    for (const p of f.plans) {
      assert.equal(
        p.picks.reduce((s, x) => s + x.price, 0),
        p.total,
      )
      assert.equal(p.picks.length, groups.length)
    }
    const price = fitBudget(f, 150000)?.total
    console.log(
      'Room',
      r + 1,
      'candidate sets',
      f.combinations,
      'frontier size',
      f.plans.length,
      'at $1,500',
      price / 100,
    )
  })
