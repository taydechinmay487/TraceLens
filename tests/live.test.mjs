import { test } from 'node:test'
import assert from 'node:assert/strict'
import { urlKey, socialId } from '../src/trace.ts'
import { analyze } from '../src/model.ts'
import { dedupe } from '../src/data.ts'
import { parseNews } from '../server/search.ts'
import { traceQuery } from '../server/trace.ts'
import { parseReddit, describe } from '../server/providers.ts'
import { articleInfo, publicLink, safeAddress } from '../server/public.ts'

const output = (obj, status = 200) => new Response(JSON.stringify(obj), { status })
const day = '2025-03-02T12:00:00Z'
const seed = 'https://www.youtube.com/watch?v=abcdefghijk'
const env = {
  X_BEARER_TOKEN: 'sample-token',
  REDDIT_ACCESS_TOKEN: 'sample-reddit',
  REDDIT_USER_AGENT: 'TraceLens test',
  YOUTUBE_API_KEY: 'sample-google',
}
test('same post URLs compare across platform formats and trackable redirects', () => {
  assert.equal(
    urlKey('https://twitter.com/abc/status/321?s=23'),
    urlKey('https://x.com/i/web/status/321'),
  )
  assert.equal(urlKey('https://youtu.be/abcdefghijk?si=feature'), urlKey(seed))
  assert.equal(urlKey('https://www.youtube.com/shorts/abcdefghijk'), urlKey(seed))
  assert.equal(
    urlKey('https://redd.it/abc123'),
    urlKey('https://old.reddit.com/r/place/comments/abc123/hello/'),
  )
  assert.equal(
    socialId(new URL('https://www.reddit.com/r/place/comments/abc123/hello/xyz')).comment,
    'xyz',
  )
  assert.notEqual(urlKey('https://example.org/?article=1'), urlKey('https://example.org/?article=2'))
  assert.equal(dedupe([{ url: seed }], [{ url: 'https://youtu.be/abcdefghijk' }]).length, 0)
})
test('direct providers attach only their own authorization and preserve cross-platform citations', async (t) => {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const u = new URL(url)
    sent.push(u.hostname)
    assert.ok(!u.href.includes('sample-'))
    if (u.hostname === 'api.x.com') {
      assert.equal(options.headers.Authorization, 'Bearer sample-token')
      return output({
        data: [
          {
            id: '100',
            author_id: '1',
            text: 'Town hall reopened',
            created_at: '2025-03-02T14:00:00Z',
            referenced_tweets: [{ type: 'retweeted', id: '99' }],
          },
        ],
        includes: {
          users: [
            { id: '1', username: 'citizen' },
            { id: '2', username: 'desk' },
          ],
          tweets: [
            {
              id: '99',
              author_id: '2',
              text: 'Grand opening',
              created_at: '2025-03-02T13:00:00Z',
              entities: { urls: [{ expanded_url: seed }] },
            },
          ],
        },
      })
    }
    if (u.hostname === 'oauth.reddit.com') {
      assert.equal(options.headers.Authorization, 'Bearer sample-reddit')
      assert.equal(options.headers['User-Agent'], 'TraceLens test')
      return output({
        data: {
          children: [
            {
              data: {
                title: 'Town hall reopened',
                author: 'reader',
                permalink: '/r/place/comments/abc123/grand_opening/',
                url: 'https://twitter.com/citizen/status/100',
                created_utc: Date.parse('2025-03-02T15:00:00Z') / 1000,
              },
            },
          ],
        },
      })
    }
    assert.equal(u.hostname, 'www.googleapis.com')
    assert.equal(options.headers['X-Goog-Api-Key'], 'sample-google')
    return output({
      items: [
        {
          id: { videoId: 'abcdefghijk' },
          snippet: { title: 'Town hall reopened', publishedAt: day, channelTitle: 'Local Station' },
        },
      ],
    })
  })
  const result = await traceQuery('town hall reopened', ['X', 'Reddit', 'YouTube'], env)
  assert.equal(sent.length, 3)
  assert.equal(result.hits.length, 4)
  const a = analyze(result.hits.map((s, i) => ({ ...s, id: String(i) })))
  assert.equal(a.origin.url, seed)
  assert.deepEqual(
    a.edges.map((e) => e.kind),
    ['Citation', 'Citation', 'Citation'],
  )
  assert.equal(JSON.stringify(result).includes('sample-'), false)
})
test('direct YouTube links retain native publication dates even if search hits quota', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.includes('/videos?')
      ? output({
          items: [
            {
              id: 'abcdefghijk',
              snippet: { title: 'An example clip', publishedAt: day, channelTitle: 'Studio' },
            },
          ],
        })
      : output({}, 429),
  )
  const { hits, trace } = await traceQuery('https://youtu.be/abcdefghijk', ['YouTube'], env)
  assert.equal(hits.length, 1)
  assert.equal(trace.seed.time, Date.parse(day))
  assert.equal(trace.coverage[0].state, 'unavailable')
  assert.match(trace.coverage[0].detail, /Rate limit/)
})
test('Reddit parent records and comments keep canonical permalinks', () => {
  const parent = {
    title: 'Original title',
    author: 'a',
    created_utc: 1700010000,
    permalink: '/r/a/comments/aaa/title/',
  }
  const rows = parseReddit({
    data: {
      children: [
        {
          data: {
            ...parent,
            author: 'b',
            created_utc: 1700020000,
            permalink: '/r/b/comments/bbb/title/',
            crosspost_parent_list: [parent],
          },
        },
      ],
    },
  })
  assert.equal(rows[0].cites, rows[1].url)
  assert.equal(rows[0].time, 1700020000000)
})
test('no timestamp or provider access does not produce a fictional source', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.includes('oembed')
      ? output({ html: '<a href="/test">Unusual local headline</a>', author_name: 'Writer' })
      : new Response('<rss><channel><title>empty</title></channel></rss>'),
  )
  const { hits, trace } = await traceQuery('https://www.reddit.com/r/town/comments/abc123/hello/', [
    'Reddit',
  ])
  assert.equal(trace.seed.title, 'Unusual local headline')
  assert.equal(trace.seed.time, undefined)
  assert.equal(trace.coverage[0].state, 'limited')
  assert.equal(hits.length, 0)
  assert.equal(describe('Reddit', {}).method, 'Index')
})
test('index attribution uses the publisher domain and avoids wrong platform labels', () => {
  const rss =
    '<rss><channel><item><title>Public news - YouTube</title><source url="https://www.youtube.com">YouTube</source><link>https://news.google.com/rss/articles/1</link><pubDate>' +
    day +
    '</pubDate></item></channel></rss>'
  assert.equal(parseNews(rss)[0].platform, 'YouTube')
  assert.equal(parseNews(rss.replace('www.youtube.com', 'example.org'))[0].platform, 'News')
})
test('a feed failure keeps Bing News results separate from direct API evidence', async (t) => {
  const link = 'https://x.com/sky/status/12345'
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).hostname === 'news.google.com') return new Response('unavailable', { status: 503 })
    assert.equal(new URL(url).hostname, 'www.bing.com')
    return new Response(
      '<rss><channel><item><title>Town hall reopened</title><News:Source>X</News:Source><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=' +
        encodeURIComponent(link) +
        '&amp;id=1</link><pubDate>' +
        day +
        '</pubDate></item></channel></rss>',
    )
  })
  const { hits, trace } = await traceQuery('Town hall reopened', ['X'])
  assert.equal(hits.length, 1)
  assert.equal(hits[0].url, link)
  assert.equal(hits[0].platform, 'X')
  assert.equal(hits[0].via, 'Bing News')
  assert.equal(trace.coverage[0].state, 'limited')
  assert.match(trace.coverage[0].detail, /Bing News/)
})
test('shared links are not counted as citations and a repeat never links to itself', () => {
  const records = [1, 2].map((i) => ({
    id: String(i),
    platform: 'X',
    url: 'https://x.com/city/status/' + i,
    author: 'person' + i,
    text: 'One post',
    time: i,
    via: 'X API',
    cites: seed,
  }))
  const a = analyze(records)
  assert.equal(a.edges[0].kind, 'Shared link')
  assert.equal(a.direct.length, 0)
})
test('article metadata uses publication time, not modification time or an unknown time zone', () => {
  const html = '<title>Town &amp; region</title><meta property="og:updated_time" content="' + day + '">'
  assert.ok(Number.isNaN(articleInfo(html).time))
  assert.ok(Number.isNaN(articleInfo(html + '<meta name="datePublished" content="2024-06-13">').time))
  const info = articleInfo(html + '<meta name="parsely-pub-date" content="' + day + '">')
  assert.equal(info.title, 'Town & region')
  assert.equal(info.time, Date.parse(day))
  assert.throws(() => publicLink('http://localhost/article'))
  assert.throws(() => publicLink('https://example.org/abc?token=private'))
  assert.equal(safeAddress('127.0.0.1'), false)
  assert.equal(safeAddress('::1'), false)
})
