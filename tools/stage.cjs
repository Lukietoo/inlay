const fs = require('node:fs'),
  vm = require('node:vm')
const { createCanvas, loadImage, Path2D, GlobalFonts } = require('@napi-rs/canvas')
const root = require('node:path').join(__dirname, '../dist/')
for (const [f, family] of [
  ['DMSans_400Regular', 'Sans'],
  ['DMSans_700Bold', 'Bold'],
  ['BodoniModa_400Regular', 'Serif'],
]) {
  GlobalFonts.registerFromPath(root + 'type/' + f + '.ttf', 'Inlay' + family)
}
global.Path2D = Path2D
for (const file of ['rooms', 'scene'])
  vm.runInThisContext(fs.readFileSync(root + file + '.js', 'utf8'), { filename: file + '.js' })
async function createStage(W, H, ratio = 1) {
  const tall = W / H < 1.2,
    key = tall ? 'tall' : 'wide',
    canvas = createCanvas(W * ratio, H * ratio)
  const c = canvas.getContext('2d')
  c.scale(ratio, ratio)
  const images = await Promise.all(
    rooms.map((r) => loadImage(root + 'rooms/' + r.file + (tall ? '-tall' : '') + '.png')),
  )
  const grids = images.map((image, i) => makeGrid(createCanvas, image.width, image.height, rooms[i][key]))
  function render(s) {
    const i = s.room
    return paint(c, W, H, images[i], grids[i], {
      excluded: 0,
      detail: 0,
      selected: -1,
      hover: null,
      priceMode: s.p > 0.2,
      ...s,
    })
  }
  function exportPic(s, f) {
    const b = render(s)
    fs.writeFileSync(f + '.jpg', canvas.toBuffer('image/jpeg', 90))
    return b
  }
  return { render, images, grids, exportPic, canvas, c, W, H }
}
module.exports = { createStage, createCanvas }
