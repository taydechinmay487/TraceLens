import assert from 'node:assert/strict'

const base = process.env.APP_URL || 'http://127.0.0.1:8080'
const get = (path, options) =>
  fetch(new URL(path, base), { signal: AbortSignal.timeout(30000), ...options })
const trace = (input) =>
  get('/api/trace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-TraceLens': '1', Origin: base },
    body: JSON.stringify({ input, channels: ['Google News', 'Hacker News', 'Mastodon'] }),
  })
assert.deepEqual(await (await get('/healthz')).json(), { status: 'ok' })
const html = await (await get('/')).text()
assert.match(html, /TraceLens/)
const assets = Array.from(html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g), (m) => m[1])
assert.ok(assets.length >= 2)
for (const path of [...assets, '/aurora.png', '/trace.svg']) {
  const response = await get(path, { method: 'HEAD' })
  assert.equal(response.status, 200, path)
  assert.ok(Number(response.headers.get('content-length')) > 0)
}
const providers = await (await get('/api/trace')).json()
assert.deepEqual(
  providers.map((p) => p.channel),
  ['X', 'Reddit', 'YouTube', 'Google News', 'Hacker News', 'Mastodon'],
)
assert.equal((await trace('')).status, 400)
assert.equal((await get('/api/search?q=x')).status, 400)
console.log('Production server, assets, health and API handlers passed.')
if (process.argv.includes('--live')) {
  const result = await (await trace('Linux kernel')).json()
  assert.ok(result.hits.length > 0, 'Expected live dated sources')
  console.log(result.trace.coverage.map(({ channel, state, count }) => ({ channel, state, count })))
}
