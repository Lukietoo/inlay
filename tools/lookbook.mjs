import stage from './stage.cjs'
import fs from 'node:fs'
import { createCatalog, sceneTypes } from '../dist/market.mjs'
import { cutout, describe, tensorBytes } from '../dist/features.mjs'
import ort from '../dist/models/ort.wasm.min.mjs'
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = new URL('../dist/models/', import.meta.url).href
const m = await ort.InferenceSession.create(fs.readFileSync('dist/models/mobile.onnx'), {
  executionProviders: ['wasm'],
})
const shop = createCatalog(JSON.parse(fs.readFileSync('dist/catalog.json')))
const s = await stage.createStage(1280, 720)
let list = []
for (let ri = 0; ri < rooms.length; ri++) {
  const row = [],
    im = s.images[ri]
  for (let [i, pt] of rooms[ri].wide.points.entries()) {
    const [, , , , x, y, w, h] = pt
    const cv = stage.createCanvas(512, 512),
      c = cv.getContext('2d')
    c.fillStyle = 'white'
    c.fillRect(0, 0, 512, 512)
    c.scale(512 / w, 512 / h)
    c.translate(-x, -y)
    c.clip(new Path2D(rooms[ri].wide.silhouettes[i]))
    c.drawImage(im, 0, 0)
    const patch = cutout(c.getImageData(0, 0, 512, 512).data, w, h)
    const result = await m.run({
      pixel_values: new ort.Tensor('float32', tensorBytes(patch, 224), [1, 3, 224, 224]),
    })
    const feature = describe(result.logits.data, patch)
    const picks = shop.find(sceneTypes[ri][i], feature)
    const unique = picks.filter((p, i) => picks.findIndex((o) => o.host === p.host) === i)
    const options = unique
      .concat(picks.filter((p) => !unique.includes(p)))
      .slice(0, 3)
      .sort((a, b) => a.price - b.price)
    row.push(
      options.map(({ name, shop, variant, url, photo, price, id }) => ({
        name,
        shop,
        variant,
        url,
        photo,
        price,
        id,
      })),
    )
    console.log(rooms[ri].items[i][0], options.map((p) => p.shop + ' ' + p.price / 100).join(' / '))
  }
  list.push(row)
}
fs.writeFileSync(process.argv[2] || 'lookbook.json', JSON.stringify(list))
await m.release()
