// Each catalog entry gets one tile. Rebuild whenever the catalog changes.
const { readFileSync, writeFileSync } = require('node:fs')
const { createCanvas, loadImage } = require('@napi-rs/canvas')
const { items } = JSON.parse(readFileSync('dist/catalog.json'))
async function build() {
  const tile = 128,
    cols = 16
  const sheet = createCanvas(cols * tile, Math.ceil(items.length / cols) * tile)
  const c = sheet.getContext('2d')
  c.fillStyle = '#fff'
  c.fillRect(0, 0, sheet.width, sheet.height)
  for (const [i, item] of items.entries()) {
    const img = await loadImage('photos/' + item.id + '.jpg')
    const scale = (tile - 2) / Math.max(img.width, img.height)
    const w = img.width * scale,
      h = img.height * scale
    c.drawImage(img, (i % cols) * tile + (tile - w) / 2, Math.floor(i / cols) * tile + (tile - h) / 2, w, h)
  }
  writeFileSync('dist/previews.webp', sheet.toBuffer('image/webp', 85))
}
build().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
