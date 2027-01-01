import { XMLParser } from 'fast-xml-parser'
import { decodeHTML } from 'entities'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { httpUrl, timeSort, type Source } from '../src/model.ts'

type Hit = Omit<Source, 'id'>
const valid = (hit: Hit) =>
  hit.url && hit.text && Number.isFinite(hit.time) && hit.time <= Date.now() + 60000
const list = <T>(items: T | T[] | undefined): T[] =>
  Array.isArray(items) ? items : items ? [items] : []
const clean = (s: unknown) =>
  String(s ?? '')
    .replace(/<[^>]*>/g, '')
    .trim()
    .slice(0, 1600)
const parser = new XMLParser({ parseTagValue: false, processEntities: false, ignoreAttributes: false })
export function indexPlatform(domain?: string) {
  const url = httpUrl(domain)
  const hostname = url ? new URL(url).hostname.replace(/^(www|m|mobile)\./, '') : ''
  if (hostname === 'x.com' || hostname === 'twitter.com') return 'X'
  if (hostname === 'youtube.com' || hostname === 'youtu.be') return 'YouTube'
  if (hostname === 'reddit.com') return 'Reddit'
  return 'News'
}
export function parseNews(xml: string): Hit[] {
  const channel = parser.parse(xml).rss?.channel
  if (!channel) throw new Error('Invalid RSS')
  return list<{
    source?: string | { '#text': string; '@_url'?: string }
    title: string
    link: string
    pubDate: string
  }>(channel.item)
    .map((s): Hit => {
      const platform = indexPlatform(typeof s.source === 'object' ? s.source['@_url'] : undefined)
      const publisher = decodeHTML(clean(typeof s.source === 'object' ? s.source['#text'] : s.source))
      const title = decodeHTML(clean(s.title))
      return {
        text:
          publisher && title.endsWith(' - ' + publisher) ? title.slice(0, -publisher.length - 3) : title,
        author: platform === 'News' ? publisher || 'News publisher' : platform + ' · Indexed result',
        via: 'Google News',
        platform,
        type: platform === 'News' ? 'Article' : platform === 'YouTube' ? 'Video' : 'Post',
        evidence:
          'Date and headline from Google News. Open the indexed link to check the original publication.',
        time: Date.parse(s.pubDate),
        url: httpUrl(s.link),
      }
    })
    .filter(valid)
}
interface Story {
  title: string
  author: string
  created_at: string
  objectID: string
  url?: string
}
export function parseStories(hits: Story[]): Hit[] {
  return hits
    .map((h): Hit => ({
      author: '@' + clean(h.author),
      via: 'Hacker News',
      platform: 'Hacker News',
      type: 'Post',
      text: clean(h.title),
      time: Date.parse(h.created_at),
      url: 'https://news.ycombinator.com/item?id=' + encodeURIComponent(h.objectID),
      cites: httpUrl(h.url),
    }))
    .filter(valid)
}

const providers = {
  'Google News': {
    url: (q: string) => 'https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=' + q,
    parse: parseNews,
  },
  'Hacker News': {
    url: (q: string) =>
      'https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=40&query=' + q,
    parse: (s: string) => parseStories(JSON.parse(s).hits),
  },
}
export const feeds = Object.keys(providers)
export async function search(term: string, selected: string[]) {
  const failures: string[] = [],
    entries: Hit[] = []
  await Promise.all(
    Object.entries(providers)
      .filter(([name]) => selected.includes(name))
      .map(async ([name, provider]) => {
        try {
          const response = await fetch(provider.url(encodeURIComponent(term)), {
            signal: AbortSignal.timeout(10000),
            redirect: 'error',
          })
          if (!response.ok) throw new Error(String(response.status))
          const body = await response.text()
          if (body.length > 3000000) throw new Error('Response too large')
          const rows = provider.parse(body).sort(timeSort).slice(0, 40)
          entries.push(...rows)
        } catch {
          failures.push(name)
        }
      }),
  )
  const hits = Array.from(new Map(entries.sort(timeSort).map((s) => [s.url, s])).values())
  return { hits, failures }
}
export async function handleSearch(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  const params = new URL(req.url || '/', 'http://localhost').searchParams
  const term = params.get('q')?.trim() || ''
  const selected = params.getAll('feed').filter((p) => feeds.includes(p))
  if (req.method !== 'GET' || term.length < 2 || term.length > 180 || !selected.length) {
    res.statusCode = 400
    res.end(JSON.stringify({ error: 'Enter a query and select a provider.' }))
    return
  }
  res.end(JSON.stringify(await search(term, selected)))
}
