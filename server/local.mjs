// Development server for the optional eBay provider. The static distribution
// also works on its own with the public Storefront catalogs.
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ebayProvider } from './ebay.mjs'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.onnx': 'application/octet-stream',
}
export function createApp(env = process.env) {
  const ebay = ebayProvider(env)
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const finish = (status, msg) => {
      res.writeHead(status)
      res.end(msg)
    }
    if (!/^((127\.0\.0\.1)|localhost)(:\d+)?$/.test(req.headers.host || '')) return finish(403)
    if (req.method !== 'GET' && req.method !== 'HEAD') return finish(405)
    let url
    try {
      url = new URL(req.url, 'http://localhost')
    } catch {
      return finish(400)
    }
    if (url.pathname === '/api/ebay') {
      if (!ebay || req.headers['x-inlay'] !== 'browse') return finish(404)
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'private, no-store')
      try {
        return finish(200, JSON.stringify(await ebay(url.searchParams.get('kind'))))
      } catch {
        return finish(503, '[]')
      }
    }
    try {
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1))
      const file = resolve(root, rel)
      if (!file.startsWith(root) || rel.includes('..' + sep) || rel.includes('\\')) return finish(404)
      let bytes = await readFile(file)
      if (ebay && file === resolve(root, 'index.html'))
        bytes = bytes.toString('utf8').replace('<head>', '<head><meta name="inlay-ebay" content="enabled">')
      res.setHeader('Content-Type', types[extname(file)] || 'text/plain; charset=utf-8')
      return finish(200, bytes)
    } catch {
      return finish(404)
    }
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8000)
  createApp().listen(port, '127.0.0.1', () => console.log('Inlay  http://127.0.0.1:' + port))
}
