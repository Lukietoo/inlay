// 30-second editorial cut. No browser chrome, navigation, cursor or setup screens.
const fs = require('node:fs')
const { createStage, createCanvas } = require('./stage.cjs')
const { loadImage } = require('@napi-rs/canvas')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const W = 1280,
  H = 720,
  D = 1.5
const focus = [2, 4, 2]
const heroTitles = ['Similar sofas', 'Similar desks', 'Similar queen beds']
const edits = [
  [
    ['67361789542649', 'Cloud Sectional'],
    ['48523687198952', 'Corduroy Sectional'],
    ['42681623609395', 'Barton Sofa'],
  ],
  [
    ['42256222093484', 'Bin Office Desk'],
    ['41146793951298', 'Holmes Desk'],
    ['40110878949462', 'Acacia Writing Desk'],
  ],
  [
    ['42458494402626', 'Velvet Platform Bed'],
    ['42262125445292', 'Dylan Platform Bed'],
    ['43461803671651', 'Morello Bed'],
  ],
]
const money = (cents) =>
  '$' +
  (cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })
const calendar = JSON.parse(fs.readFileSync(__dirname + '/../dist/catalog.json'))
async function run() {
  const stage = await createStage(W, H, D)
  const options = await Promise.all(
    edits.map(async (list) =>
      Promise.all(
        list.map(async ([id, title]) => {
          const p = calendar.items.find((o) => o.id === id)
          return { ...p, title, img: await loadImage('photos/' + id + '.jpg') }
        }),
      ),
    ),
  )
  const sources = JSON.parse(fs.readFileSync('lookbook.json'))
  for (let i = 0; i < 3; i++) sources[i][focus[i]] = options[i]
  const canvas = stage.canvas,
    c = stage.c
  const artboards = []
  for (let i = 0; i < 3; i++) {
    const im = stage.images[i]
    const F = frame(W, H, im.width, im.height)
    const geom = rooms[i].wide,
      idx = focus[i]
    const el = geom.points[idx],
      xx = F.x + el[0] * F.scale,
      yy = F.y + el[1] * F.scale
    const shape = new Path2D(geom.silhouettes[idx])
    const labels = geom.points.map(([a, b, x, y], k) => ({
      x: F.x + a * F.scale,
      y: F.y + b * F.scale,
      tx: F.x + x * F.scale,
      ty: F.y + y * F.scale,
      w: 161,
      h: 62,
      name: rooms[i].items[k][0],
      price: money(sources[i][k][0].price),
    }))
    // Keep text in open areas rather than the furniture outlines.
    if (i === 1) {
      labels[4].ty = 590
      labels[4].tx = 882
      labels[0].tx = 177
    }
    if (i === 2) {
      labels[1].tx = 155
      labels[2].tx = 805
      labels[5].tx = 1118
    }
    artboards.push({ im, F, labels, shape, xx, yy })
  }
  function comparison(i, t, amount) {
    const { xx, yy } = artboards[i]
    alpha(c, amount, () => {
      c.fillStyle = fade(c, 0, 387, 0, 720, [
        [0, 'rgba(15,14,12,0)'],
        [0.46, 'rgba(15,14,12,.76)'],
        [0.7, 'rgba(15,14,12,.96)'],
        [1, '#100f0d'],
      ])
      c.fillRect(0, 382, W, 338)
      const height = 535
      c.save()
      c.shadowColor = '#151311'
      c.shadowBlur = 6
      word(c, heroTitles[i], 49, height - 19, 38, 'Serif', WHITE, 'left', -1.6)
      word(c, 'USD    /    DEC 2026', W - 48, height - 20, 14, 'Bold', '#f5f0e9', 'right', 1.5)
      c.restore()
      const mid = 640
      const sweep = ramp(t, 5.08, 5.84)
      path(
        c,
        [mid - (mid - 50) * sweep, height, mid + (mid - 50) * sweep, height],
        'rgba(255,255,255,.5)',
        1.1,
      )
      const stem = height - yy
      path(c, [xx, yy, xx, yy + stem * ramp(t, 5.02, 5.6)], WHITE, 1.4)
      circle(c, xx, yy, 6, WHITE, 'rgba(0,0,0,.42)', 1)
      circle(c, xx, yy, 11, null, WHITE, 1.1)
      for (let j = 0; j < 3; j++) {
        const e = ramp(t, 5.48 + j * 0.19, 6.06 + j * 0.19)
        const x = 50 + j * 400,
          y = 559 + (1 - e) * 18
        const p = options[i][j]
        alpha(c, e, () => {
          circle(c, x + 58, height, 3.3, WHITE)
          const w = 120,
            h = 118
          c.save()
          round(c, x, y, w, h, 5, '#fff')
          c.clip()
          let f = Math.min(w / p.img.width, h / p.img.height)
          c.drawImage(
            p.img,
            x + (w - f * p.img.width) / 2,
            y + (h - f * p.img.height) / 2,
            f * p.img.width,
            f * p.img.height,
          )
          c.restore()
          const X = x + w + 18
          word(c, p.shop.toUpperCase(), X, y + 23, 13.6, 'Bold', '#e4dfd5', 'left', 1.32)
          word(c, p.title, X, y + 54, 21, 'Sans', WHITE, 'left', -0.47)
          word(c, money(p.price), X, y + 102, 32, 'Bold', WHITE, 'left', -1.4)
        })
      }
    })
  }
  function draw(i, t) {
    const { im, F, labels, shape } = artboards[i]
    const z = 1 + (i === 0 ? 0.096 : 0.044) * (1 - ramp(t, -0.6, 2.13))
    const p = ramp(t, 1.21, 3.92)
    const detail = ramp(t, 4.78, 5.69)
    const exit = ramp(t, 8.94, 9.75)
    const opacity = 1 - exit
    c.save()
    c.translate(640, 353)
    c.scale(z, z)
    c.translate(-640, -353)
    photo(c, im, F)
    alpha(c, opacity, () => {
      sweep(c, stage.grids[i], F, p)
      alpha(c, detail, () => {
        c.fillStyle = 'rgba(16,14,10,.28)'
        c.fillRect(0, 0, W, H)
        c.save()
        c.translate(F.x, F.y)
        c.scale(F.scale, F.scale)
        c.save()
        c.clip(shape)
        c.drawImage(im, 0, 0)
        c.restore()
        c.lineWidth = 1.5 / F.scale
        c.lineJoin = 'round'
        c.strokeStyle = 'white'
        c.stroke(shape)
        c.restore()
      })
      for (const label of labels) {
        const a = 0.06 + (0.63 * label.x) / W
        const f = ramp(p, a, a + 0.14)
        const show = ramp(p, a + 0.07, a + 0.21)
        const v = 1 - ramp(t, 4.76, 5.27)
        if (!v || !f) continue
        c.save()
        c.shadowColor = 'rgba(10,7,3,.76)'
        c.shadowBlur = 7
        plotLeader(c, label, v * f, f, false)
        alpha(c, v * show, () => {
          const x = label.tx - label.w / 2,
            y = label.ty - label.h / 2 + 8 * (1 - show)
          c.save()
          c.shadowBlur = 17
          c.translate(label.tx, y + 31)
          c.scale(2.05, 1)
          const mist = c.createRadialGradient(0, 0, 5, 0, 0, 60)
          mist.addColorStop(0, 'rgba(0,0,0,.59)')
          mist.addColorStop(0.48, 'rgba(0,0,0,.4)')
          mist.addColorStop(1, 'rgba(0,0,0,0)')
          c.fillStyle = mist
          c.shadowBlur = 0
          c.fillRect(-60, -60, 120, 120)
          c.restore()
          word(c, label.name, label.tx, y + 20, 18, 'Sans', WHITE, 'center', -0.26)
          font(c, 27, 'Bold')
          const start = label.tx - (c.measureText(label.price).width + 31) / 2
          word(c, 'from', start, y + 50, 14, 'Sans', WHITE)
          word(c, label.price, start + 35, y + 52, 27, 'Bold', WHITE, 'left', -0.78)
        })
        c.restore()
      }
    })
    c.restore()
    comparison(i, t, detail * opacity)
  }
  function render(t) {
    const i = Math.min(2, Math.floor(t / 10)),
      local = t - i * 10
    draw(i, local)
    const seam = Math.min(local, 10 - local)
    if (seam < 0.25 && !(i === 0 && local < 1))
      alpha(c, 1 - ramp(seam, 0, 0.25), () => {
        c.fillStyle = '#15110e'
        c.fillRect(0, 0, W, H)
      })
  }
  if (process.argv.includes('proof')) {
    for (const t of [0, 2.44, 4, 6.8, 14, 17, 24, 27]) {
      render(t)
      const a = createCanvas(896, 504)
      a.getContext('2d').drawImage(canvas, 0, 0, 896, 504)
      fs.writeFileSync('frame' + t + '.jpg', a.toBuffer('image/jpeg', 94))
    }
    return
  }
  const ff = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      '1920x1080',
      '-framerate',
      '30',
      '-i',
      'pipe:0',
      '-i',
      'sound.wav',
      '-t',
      '30',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-c:v',
      'libx264',
      '-crf',
      '16',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-threads',
      '5',
      '-movflags',
      '+faststart',
      'Inlay-Three-Rooms.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const done = once(ff, 'exit')
  for (let i = 0; i < 900; i++) {
    render(i / 30)
    if (!ff.stdin.write(canvas.data())) await once(ff.stdin, 'drain')
    if (i % 150 === 0) console.log(i)
  }
  ff.stdin.end()
  if ((await done)[0]) throw Error('MP4 encoding failed')
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
