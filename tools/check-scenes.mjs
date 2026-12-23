// Exercise the real drawing and hit-target code at phone and desktop sizes.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import stage from './stage.cjs'
import { createCatalog, sceneTypes } from '../dist/market.mjs'
import { planRoom, studyFeature } from '../dist/optimizer.mjs'
const { loadImage } = createRequire(import.meta.url)('@napi-rs/canvas')
const atlas = await loadImage('dist/previews.webp')
const book = createCatalog(JSON.parse(readFileSync('dist/catalog.json')))
const features = JSON.parse(readFileSync('dist/studies.json'))
for (const [w, h] of [
  [390, 844],
  [1363, 936],
  [844, 390],
]) {
  const s = await stage.createStage(w, h)
  for (const [room, row] of features.entries()) {
    const plans = planRoom(
      book,
      row.map((v, i) => ({ kind: sceneTypes[room][i], feature: studyFeature(v) })),
    ).plans
    const base = { room, p: 1, atlas, priceMode: true }
    const targets = s.render(base)
    assert.equal(targets.filter((b) => b.id.startsWith('tag')).length, row.length)
    for (const plan of [plans[0], plans.at(-1)]) {
      const preview = s.render({ ...base, preview: plan.picks, panelTop: h - (h < 500 ? 144 : 220) })
      assert.deepEqual(preview, [])
    }
    assert.deepEqual(s.render(base), targets)
  }
  console.log('Verified all three scenes and budget previews at', w, h)
}
