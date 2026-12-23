import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createCatalog, sceneTypes } from '../dist/market.mjs'
import { roomFrontier, fitBudget, parseBudget, planRoom, studyFeature } from '../dist/optimizer.mjs'
const read = (name) => JSON.parse(fs.readFileSync(new URL('../dist/' + name + '.json', import.meta.url)))
const book = createCatalog(read('catalog'))
const studies = read('studies').map((row, r) =>
  row.map((v, i) => ({ feature: studyFeature(v), kind: sceneTypes[r][i] })),
)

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

for (const [r, items] of studies.entries())
  test('room ' + (r + 1) + ' matches exhaustive search at every cost boundary', () => {
    const groups = items.map((i) => book.find(i.kind, i.feature, 'similar'))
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
