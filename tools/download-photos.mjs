// Optional build input for re-indexing the catalog and rendering the film.
import fs from 'node:fs/promises'
const catalog = JSON.parse(await fs.readFile('dist/catalog.json', 'utf8'))
await fs.mkdir('photos', { recursive: true })
const queue = catalog.items.slice()
async function getNext() {
  while (queue.length) {
    const item = queue.shift()
    const target = 'photos/' + item.id + '.jpg'
    if (!/^\d+$/.test(item.id) || !item.photo.startsWith('https://cdn.shopify.com/'))
      throw Error('Invalid source')
    if (await fs.stat(target).catch(() => false)) continue
    const res = await fetch(item.photo, { signal: AbortSignal.timeout(20000) })
    if (res.ok && res.headers.get('content-type')?.startsWith('image/'))
      await fs.writeFile(target, new Uint8Array(await res.arrayBuffer()))
    else console.error('Unavailable thumbnail', item.id)
  }
}
await Promise.all([getNext(), getNext(), getNext()])
