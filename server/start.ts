import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { createHandler } from './trace.ts'
import { handleSearch } from './search.ts'

const port = Number(process.env.PORT || 8080)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
const host = process.env.HOST || '127.0.0.1'
const trace = createHandler({
  X_BEARER_TOKEN: process.env.X_BEARER_TOKEN,
  YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
  REDDIT_ACCESS_TOKEN: process.env.REDDIT_ACCESS_TOKEN,
  REDDIT_USER_AGENT: process.env.REDDIT_USER_AGENT,
  REDDIT_CLIENT_ID: process.env.REDDIT_CLIENT_ID,
  REDDIT_CLIENT_SECRET: process.env.REDDIT_CLIENT_SECRET,
})

// Only serve the production bundle. Never map an incoming path onto the filesystem.
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const root = resolve(import.meta.dirname, '../dist')
const assets = new Map<string, { body: Buffer; mime: string }>()
for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
  const mime = types[extname(file.name)]
  if (!file.isFile() || !mime) continue
  const path = resolve(file.parentPath, file.name)
  const route = path.slice(root.length).split(sep).join('/')
  if (route.startsWith('/assets/') || ['/index.html', '/aurora.png', '/trace.svg'].includes(route))
    assets.set(route, { body: readFileSync(path), mime })
}
if (!assets.has('/index.html')) throw new Error('Run npm run build before starting TraceLens.')

let searching = 0
async function route(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  const path = req.url?.split('?', 1)[0] || '/'
  if (path === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end('{"status":"ok"}')
    return
  }
  if (path === '/api/trace' || path === '/api/search') {
    if (path === '/api/trace' && req.method === 'GET') return trace(req, res)
    if (req.headers['sec-fetch-site'] === 'cross-site') {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end('{"error":"Use the TraceLens app to search."}')
      return
    }
    if (searching >= 10) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '10' })
      res.end('{"error":"Search is busy. Try again in a few seconds."}')
      return
    }
    searching++
    try {
      await (path === '/api/trace' ? trace(req, res) : handleSearch(req, res))
    } finally {
      searching--
    }
    return
  }
  const asset = assets.get(path === '/' ? '/index.html' : path)
  if (!asset) {
    res.writeHead(404).end()
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  res.writeHead(200, {
    'Content-Type': asset.mime,
    'Content-Length': asset.body.length,
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  res.end(req.method === 'HEAD' ? undefined : asset.body)
}
const server = createServer({ requestTimeout: 30000, headersTimeout: 15000 }, (req, res) => {
  route(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end('{"error":"Could not complete the request."}')
  })
})
server.listen(port, host, () => console.log('TraceLens listening on ' + host + ':' + port))
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close())
}
