import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { createApp } from '../server/local.mjs'

// Raw requests, so the Host header and odd paths reach the server unchanged.
function request(port, path, { method = 'GET', host = '127.0.0.1:' + port, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host, ...headers } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    })
    req.on('error', reject)
    req.end()
  })
}
async function serve(t, env = {}) {
  const server = createApp(env)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return server.address().port
}
const index = readFileSync(new URL('../dist/index.html', import.meta.url))

test('the local server serves the app with types and nosniff', async (t) => {
  const port = await serve(t)
  for (const [path, type] of [
    ['/', 'text/html; charset=utf-8'],
    ['/index.html', 'text/html; charset=utf-8'],
    ['/main.js', 'text/javascript'],
    ['/optimizer.mjs', 'text/javascript'],
    ['/catalog.json', 'application/json'],
    ['/models/ort-wasm-simd-threaded.wasm', 'application/wasm'],
    ['/models/mobile.onnx', 'application/octet-stream'],
  ]) {
    const res = await request(port, path)
    assert.equal(res.status, 200, path)
    assert.equal(res.headers['content-type'], type, path)
    assert.equal(res.headers['x-content-type-options'], 'nosniff', path)
  }
  const home = await request(port, '/')
  assert.deepEqual(home.body, index)
  assert.doesNotMatch(home.body.toString(), /inlay-ebay/)
  const head = await request(port, '/main.js', { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.body.length, 0)
})

test('only loopback Host names and read methods are accepted', async (t) => {
  const port = await serve(t)
  assert.equal((await request(port, '/', { host: 'localhost:' + port })).status, 200)
  assert.equal((await request(port, '/', { host: 'localhost' })).status, 200)
  for (const host of ['evil.example', '127.0.0.1.evil.example', 'localhost:80@evil.example', 'LOCALHOST.evil.example'])
    assert.equal((await request(port, '/', { host })).status, 403, host)
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS'])
    assert.equal((await request(port, '/', { method })).status, 405, method)
})

test('paths outside dist, directories and malformed paths are not served', async (t) => {
  const port = await serve(t)
  for (const path of [
    '/../server/local.mjs',
    '/..%2fserver%2flocal.mjs',
    '/%2e%2e/server/ebay.mjs',
    '/models/..%2f..%2fserver%2febay.mjs',
    '/..%5cserver%5clocal.mjs',
    '/%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd',
    '/main.js%00.png',
    '/%E0%A4%A',
    '/models/',
    '/models',
    '/missing.js',
  ]) {
    const res = await request(port, path)
    assert.equal(res.status, 404, path)
    assert.equal(res.body.length, 0, path)
  }
})

test('the eBay endpoint is off without credentials', async (t) => {
  const port = await serve(t)
  assert.equal((await request(port, '/api/ebay?kind=sofa', { headers: { 'x-inlay': 'browse' } })).status, 404)
})

test('with credentials the page is flagged and the endpoint needs its header', async (t) => {
  const calls = []
  const real = globalThis.fetch
  let down = false
  // ebayProvider captures fetch when createApp runs. Nothing reaches eBay.
  globalThis.fetch = async (url, req) => {
    calls.push(String(url))
    if (down) return new Response('no', { status: 500 })
    if (req.method === 'POST') return Response.json({ access_token: 'fixture', expires_in: 7200 })
    return Response.json({
      itemSummaries: [
        {
          itemId: 'v1|1|0',
          title: 'Linen sofa',
          itemWebUrl: 'https://www.ebay.com/itm/1',
          buyingOptions: ['FIXED_PRICE'],
          price: { value: '209.00', currency: 'USD' },
        },
      ],
    })
  }
  let port
  try {
    port = await serve(t, { EBAY_CLIENT_ID: 'fixture', EBAY_CLIENT_SECRET: 'fixture' })
  } finally {
    globalThis.fetch = real
  }
  const home = await request(port, '/')
  assert.match(home.body.toString(), /<head><meta name="inlay-ebay" content="enabled">/)
  assert.equal((await request(port, '/api/ebay?kind=sofa')).status, 404)
  assert.equal(calls.length, 0)
  const ok = await request(port, '/api/ebay?kind=sofa', { headers: { 'x-inlay': 'browse' } })
  assert.equal(ok.status, 200)
  assert.equal(ok.headers['content-type'], 'application/json')
  assert.equal(ok.headers['cache-control'], 'private, no-store')
  assert.deepEqual(
    JSON.parse(ok.body).map((r) => [r.name, r.price, r.shop]),
    [['Linen sofa', 20900, 'eBay']],
  )
  const unknown = await request(port, '/api/ebay?kind=__proto__', { headers: { 'x-inlay': 'browse' } })
  assert.deepEqual(JSON.parse(unknown.body), [])
  down = true
  const failed = await request(port, '/api/ebay?kind=chair', { headers: { 'x-inlay': 'browse' } })
  assert.equal(failed.status, 503)
  assert.equal(failed.body.toString(), '[]')
  assert.ok(calls.every((u) => new URL(u).hostname === 'api.ebay.com'))
})
