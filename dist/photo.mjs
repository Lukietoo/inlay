import { names } from './market.mjs'
function piece(o, data) {
  const hit = data?.find(o.kind, o.feature)[0]
  const p = [names[o.kind], hit ? hit.price / 100 : null, 'Comparable item', '']
  p.kind = o.kind
  p.offer = hit
  p.shape = o
  p.feature = o.feature
  return p
}
export function manualPiece(point, kind, img) {
  const { x, y } = point,
    rx = 0.15,
    ry = Math.min(0.22, (rx * img.width) / img.height)
  const box = [Math.max(0, x - rx), Math.max(0, y - ry), Math.min(1, x + rx), Math.min(1, y + ry)]
  const [x0, y0, x1, y1] = box
  const d =
    'M' +
    x0 * img.width +
    ' ' +
    y0 * img.height +
    'H' +
    x1 * img.width +
    'V' +
    y1 * img.height +
    'H' +
    x0 * img.width +
    'Z'
  return piece({ ax: x, ay: y, kind, box, path: d })
}
export function personalRoom(img, result, data) {
  const r = {
    personal: true,
    title: 'Your room',
    type: 'Photo',
    items: result.objects.map((o) => piece(o, data)),
    asset: { img, geometry: { plane: result.plane, personal: true, details: '' } },
  }
  rebuild(r)
  return r
}
export function rebuild(r, factory) {
  const { img, geometry: g } = r.asset,
    w = img.width,
    h = img.height
  r.wide = g
  r.tall = g
  g.points = r.items.map((p) => {
    const { ax, ay, box } = p.shape
    const [x0, y0, x1, y1] = box
    const u = Math.min(0.89, Math.max(0.11, ax + (ax > 0.5 ? 0.115 : -0.115)))
    const v = ay < 0.69 ? Math.max(0.05, ay - 0.24) : Math.min(0.96, ay + 0.11)
    return [ax * w, ay * h, u, v, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h]
  })
  g.silhouettes = r.items.map((p) => p.shape.path)
  if (factory) r.asset.grid = makeGrid(factory, w, h, g)
}
