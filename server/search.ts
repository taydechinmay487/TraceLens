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
export function parseNews(xml: string, via: 'Google News' | 'Bing News' = 'Google News'): Hit[] {
  const channel = parser.parse(xml).rss?.channel
  if (!channel) throw new Error('Invalid RSS')
  return list<{
    source?: string | { '#text': string; '@_url'?: string }
    'News:Source'?: string
    title: string
    link: string
    pubDate: string
  }>(channel.item)
    .map((s): Hit => {
      let url = httpUrl(decodeHTML(clean(s.link)))
      if (url && via === 'Bing News') {
        const wrapper = new URL(url)
        if (wrapper.hostname === 'www.bing.com' && wrapper.pathname === '/news/apiclick.aspx')
          url = httpUrl(wrapper.searchParams.get('url'))
      }
      const platform = indexPlatform(
        via === 'Bing News' ? url : typeof s.source === 'object' ? s.source['@_url'] : undefined,
      )
      const publisher = decodeHTML(
        clean(s['News:Source'] || (typeof s.source === 'object' ? s.source['#text'] : s.source)),
      )
      const title = decodeHTML(clean(s.title))
      return {
        text:
          publisher && title.endsWith(' - ' + publisher) ? title.slice(0, -publisher.length - 3) : title,
        author: platform === 'News' ? publisher || 'News publisher' : platform + ' · Indexed result',
        via,
        platform,
        type: platform === 'News' ? 'Article' : platform === 'YouTube' ? 'Video' : 'Post',
        evidence:
          'Date and headline from ' + via + '. Open the indexed link to check the original publication.',
        time: Date.parse(s.pubDate),
        url,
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

async function feedText(url: string, timeout: number) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout), redirect: 'error' })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error('Feed unavailable')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let body = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) return body + decoder.decode()
    size += value.length
    if (size > 3_000_000) {
      await reader.cancel()
      throw new Error('Feed too large')
    }
    body += decoder.decode(value, { stream: true })
  }
}
export async function newsFeed(term: string) {
  const q = encodeURIComponent(term)
  try {
    const rss = await feedText(
      'https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=' + q,
      4000,
    )
    return { hits: parseNews(rss), via: 'Google News' }
  } catch {
    const rss = await feedText('https://www.bing.com/news/search?format=rss&q=' + q, 6000)
    return { hits: parseNews(rss, 'Bing News'), via: 'Bing News' }
  }
}
export const feeds = ['Google News', 'Hacker News']
export async function search(term: string, selected: string[]) {
  const failures: string[] = [],
    entries: Hit[] = []
  await Promise.all(
    feeds
      .filter((name) => selected.includes(name))
      .map(async (name) => {
        try {
          const rows =
            name === 'Google News'
              ? (await newsFeed(term)).hits
              : parseStories(
                  JSON.parse(
                    await feedText(
                      'https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=40&query=' +
                        encodeURIComponent(term),
                      10000,
                    ),
                  ).hits,
                )
          entries.push(...rows.sort(timeSort).slice(0, 40))
        } catch {
          failures.push(name === 'Google News' ? 'Google News and Bing News' : name)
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
