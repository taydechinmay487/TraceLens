import { decodeHTML } from 'entities'
import { httpUrl, unique } from '../src/model.ts'
import { type Match, type Channel, type Coverage, socialId, urlKey } from '../src/trace.ts'
import { newsFeed, parseStories } from './search.ts'

export type Credentials = {
  X_BEARER_TOKEN?: string
  YOUTUBE_API_KEY?: string
  REDDIT_USER_AGENT?: string
  REDDIT_ACCESS_TOKEN?: string
  REDDIT_CLIENT_ID?: string
  REDDIT_CLIENT_SECRET?: string
}
export const validHit = (s: Match) =>
  !!httpUrl(s.url) &&
  !!s.text.trim() &&
  Number.isFinite(s.time) &&
  s.time > 0 &&
  s.time <= Date.now() + 60000
export const cleanText = (value: string) =>
  decodeHTML((value || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2400)
export function configured(channel: Channel, env: Credentials) {
  if (channel === 'X') return !!env.X_BEARER_TOKEN
  if (channel === 'Reddit')
    return !!(
      env.REDDIT_USER_AGENT &&
      (env.REDDIT_ACCESS_TOKEN || (env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET))
    )
  if (channel === 'YouTube') return !!env.YOUTUBE_API_KEY
  return true
}
export function describe(channel: Channel, env: Credentials): Coverage {
  const direct = configured(channel, env)
  return {
    channel,
    state: 'ready',
    count: 0,
    method: !direct
      ? 'Index'
      : channel === 'Google News'
        ? 'Feed'
        : channel === 'Mastodon'
          ? 'Hashtag'
          : 'API',
    detail: !direct
      ? channel === 'Reddit'
        ? 'Public previews and limited Google or Bing News results. Direct search needs approved OAuth access.'
        : 'Google or Bing News results and public previews. Direct search needs API access.'
      : {
          X: 'Recent posts, replies and referenced posts from the last seven days of search.',
          Reddit: 'Submissions and linked crossposts.',
          YouTube: 'Videos ordered by publication date.',
          'Hacker News': 'Newest matching stories.',
          'Google News': 'Google News headlines, with Bing News if Google is unavailable.',
          Mastodon: 'Public hashtag timeline on mastodon.social.',
        }[channel],
  }
}
export class ServiceError extends Error {
  constructor(status: number) {
    super(
      status === 429
        ? 'Rate limit reached. Try again later.'
        : status === 401 || status === 403
          ? 'Access denied. Check API access and quota.'
          : status === 402
            ? 'API credits required.'
            : 'Provider returned HTTP ' + status + '.',
    )
  }
}
export async function read(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(8500), redirect: 'error' })
  if (!response.ok) throw new ServiceError(response.status)
  const reader = response.body?.getReader()
  if (!reader) throw new Error()
  let total = 0
  const decoder = new TextDecoder()
  let text = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    total += value.length
    if (total > 4_000_000) {
      await reader.cancel()
      throw new Error('Response exceeds size limit.')
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}
export const json = async <T>(url: string, init?: RequestInit): Promise<T> =>
  JSON.parse(await read(url, init))
const params = (data: Record<string, string>) => '?' + new URLSearchParams(data).toString()
const allowed = (links: (string | undefined)[]) =>
  unique(links.map(httpUrl).filter((u): u is string => !!u)).slice(0, 12)
const postUrl = (id: string) => 'https://x.com/i/web/status/' + id
interface Tweet {
  id: string
  author_id: string
  text: string
  created_at: string
  referenced_tweets?: { type: string; id: string }[]
  entities?: { urls?: { expanded_url: string }[] }
}
interface XResponse {
  data?: Tweet | Tweet[]
  includes?: { users?: { id: string; username: string }[]; tweets?: Tweet[] }
}
export function parseX(response: XResponse) {
  const authors = new Map(response.includes?.users?.map((u) => [u.id, u.username]))
  const posts = response.data ? (Array.isArray(response.data) ? response.data : [response.data]) : []
  return [...posts, ...(response.includes?.tweets || [])]
    .filter((t) => /^\d+$/.test(t.id))
    .map((t, i): Match => {
      const name = authors.get(t.author_id)
      const references = allowed([
        ...(t.referenced_tweets || []).map((r) => postUrl(r.id)),
        ...(t.entities?.urls || []).map((r) => r.expanded_url),
      ])
      return {
        via: 'X API',
        author: name ? '@' + name : 'X user ' + t.author_id,
        platform: 'X',
        type: 'Post',
        text: t.text || '',
        time: Date.parse(t.created_at),
        url: name ? 'https://x.com/' + encodeURIComponent(name) + '/status/' + t.id : postUrl(t.id),
        cites: references[0],
        references,
        evidence: i >= posts.length ? 'Referenced by a post returned by X.' : undefined,
      }
    })
    .filter(validHit)
}
async function xApi(env: Credentials, query: string, id?: string, seed?: string) {
  const fields = {
    'tweet.fields': 'created_at,author_id,entities,referenced_tweets',
    'user.fields': 'username',
    expansions: 'author_id,referenced_tweets.id,referenced_tweets.id.author_id',
  }
  const url =
    'https://api.x.com/2/tweets/' +
    (id
      ? id + params(fields)
      : 'search/recent' +
        params({
          ...fields,
          query: seed
            ? '(' + query + ') OR conversation_id:' + seed + ' OR quotes_of_tweet_id:' + seed
            : query,
          max_results: '30',
        }))
  return parseX(
    await json<XResponse>(url, { headers: { Authorization: 'Bearer ' + env.X_BEARER_TOKEN } }),
  )
}

interface RedditPost {
  author: string
  permalink: string
  title?: string
  selftext?: string
  body?: string
  created_utc: number
  url?: string
  is_video?: boolean
  post_hint?: string
  crosspost_parent_list?: RedditPost[]
  parent_id?: string
  link_permalink?: string
}
interface RedditResponse {
  data: { children: { data: RedditPost }[] }
}
export function parseReddit(response: RedditResponse) {
  const out: Match[] = []
  function add(p: RedditPost, parent = false) {
    if (
      !p?.permalink?.startsWith('/') ||
      !p.author ||
      p.author === '[deleted]' ||
      ['[removed]', '[deleted]'].includes(p.body || p.selftext || '')
    )
      return
    const url = 'https://www.reddit.com' + p.permalink
    const ref = p.crosspost_parent_list?.[0]?.permalink
    const references = allowed([
      ref?.startsWith('/') ? 'https://www.reddit.com' + ref : undefined,
      p.link_permalink,
      p.url !== url ? p.url : undefined,
    ])
    out.push({
      via: 'Reddit API',
      author: 'u/' + p.author,
      platform: 'Reddit',
      type: p.is_video ? 'Video' : p.post_hint === 'image' ? 'Image' : 'Post',
      text: [p.title, p.selftext, p.body].filter(Boolean).join(' ').slice(0, 2400),
      url,
      time: p.created_utc * 1000,
      cites: references[0],
      references,
      evidence: parent ? 'Reddit crosspost parent.' : undefined,
    })
    if (!parent && p.crosspost_parent_list?.length) add(p.crosspost_parent_list[0], true)
  }
  for (const row of response.data.children) add(row.data)
  return out.filter(validHit)
}
let appToken: { key: string; token: string; expires: number } | undefined
async function reddit(env: Credentials, query: string, fullname?: string) {
  const agent = env.REDDIT_USER_AGENT!
  let token = env.REDDIT_ACCESS_TOKEN
  if (!token) {
    const key = env.REDDIT_CLIENT_ID!
    if (appToken && appToken.key === key && appToken.expires > Date.now()) token = appToken.token
    else {
      const result = await json<{ access_token: string; expires_in: number }>(
        'https://www.reddit.com/api/v1/access_token',
        {
          method: 'POST',
          headers: {
            'User-Agent': agent,
            Authorization: 'Basic ' + btoa(key + ':' + env.REDDIT_CLIENT_SECRET),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: 'grant_type=client_credentials',
        },
      )
      if (!result.access_token) throw new ServiceError(401)
      token = result.access_token
      appToken = { key, token, expires: Date.now() + Math.max(0, result.expires_in - 60) * 1000 }
    }
  }
  const url =
    'https://oauth.reddit.com/' +
    (fullname
      ? 'api/info' + params({ id: fullname, raw_json: '1' })
      : 'search' + params({ q: query, sort: 'new', type: 'link', limit: '40', raw_json: '1' }))
  return parseReddit(
    await json<RedditResponse>(url, {
      headers: { 'User-Agent': agent, Authorization: 'Bearer ' + token },
    }),
  )
}

interface Videos {
  items?: {
    id: string | { videoId: string }
    snippet: { publishedAt: string; channelTitle: string; title: string; description: string }
  }[]
}
export function parseYouTube(response: Videos) {
  return (response.items || [])
    .map((item): Match => {
      const id = typeof item.id === 'string' ? item.id : item.id.videoId
      const s = item.snippet
      const references = allowed((s.description || '').match(/https?:\/\/[^\s<>]+/gi) || [])
      return {
        platform: 'YouTube',
        type: 'Video',
        via: 'YouTube API',
        url: 'https://www.youtube.com/watch?v=' + encodeURIComponent(id),
        time: Date.parse(s.publishedAt),
        author: decodeHTML(s.channelTitle),
        text: decodeHTML(s.title),
        references,
        cites: references[0],
      }
    })
    .filter(validHit)
}
async function youtube(env: Credentials, query: string, id?: string) {
  const url =
    'https://www.googleapis.com/youtube/v3/' +
    (id
      ? 'videos' + params({ id, part: 'snippet' })
      : 'search' + params({ part: 'snippet', type: 'video', q: query, order: 'date', maxResults: '30' }))
  return parseYouTube(await json<Videos>(url, { headers: { 'X-Goog-Api-Key': env.YOUTUBE_API_KEY! } }))
}
interface Status {
  account: { acct: string }
  url: string
  content: string
  created_at: string
  visibility: string
  card?: { url: string }
}
async function mastodon(topic: string) {
  const statuses = await json<Status[]>(
    'https://mastodon.social/api/v1/timelines/tag/' + encodeURIComponent(topic) + '?limit=40',
  )
  return statuses
    .filter((s) => s.visibility === 'public')
    .map((s): Match => ({
      platform: 'Mastodon',
      via: 'Mastodon',
      author: '@' + s.account.acct,
      type: 'Post',
      url: httpUrl(s.url),
      time: Date.parse(s.created_at),
      text: cleanText(s.content),
      cites: httpUrl(s.card?.url),
    }))
    .filter(validHit)
}
const domains = { X: 'x.com', Reddit: 'reddit.com', YouTube: 'youtube.com' }
export async function indexed(query: string, site?: keyof typeof domains, coverage?: Coverage) {
  const q = (site ? 'site:' + domains[site] + ' ' : '') + query
  const { hits: news, via } = await newsFeed(q)
  if (coverage)
    coverage.detail =
      (via === 'Bing News' ? 'Google News unavailable. ' : '') +
      (site ? 'Limited ' + site + ' coverage through ' + via + '.' : 'Headlines from ' + via + '.')
  return news.filter((s) => !site || s.platform === site).slice(0, 40)
}
export async function directSeed(url: URL, env: Credentials) {
  const post = socialId(url)
  if (!post || !configured(post.channel, env)) return []
  if (post.channel === 'X') return xApi(env, '', post.id)
  if (post.channel === 'YouTube') return youtube(env, '', post.id)
  if (post.channel === 'Reddit')
    return reddit(env, '', post.comment ? 't1_' + post.comment : 't3_' + post.id)
  const story = await json<{ author: string; created_at: string; title: string; url: string }>(
    'https://hn.algolia.com/api/v1/items/' + post.id,
  )
  return parseStories([{ ...story, objectID: post.id }])
}
type HnResult = Parameters<typeof parseStories>[0][number] & { comment_text?: string }
async function hackerNews(query: string, seed?: URL) {
  const base = 'https://hn.algolia.com/api/v1/search_by_date'
  const stories = json<{ hits: HnResult[] }>(
    base + params({ tags: 'story', hitsPerPage: '40', query }),
  ).then((result) => parseStories(result.hits))
  if (!seed) return stories
  // A direct share may carry a completely different headline. Search for
  // the identifier too, and require the full URL to match before adding it.
  const id = socialId(seed)
  const needle = id?.comment || id?.id || seed.pathname.split('/').filter(Boolean).at(-1)
  if (!needle || needle.length < 5) return stories
  const linked = json<{ hits: HnResult[] }>(
    base +
      params({ query: needle, hitsPerPage: '40', restrictSearchableAttributes: 'url,comment_text' }),
  ).then((result) =>
    result.hits.flatMap((h) => {
      const urls = allowed([
        h.url,
        ...Array.from((h.comment_text || '').matchAll(/href="([^"]+)"/gi), (m) => decodeHTML(m[1])),
      ])
      const target = urls.find((u) => urlKey(u) === urlKey(seed.href))
      if (!target) return []
      return parseStories([{ ...h, title: h.title || cleanText(h.comment_text || ''), url: target }])
    }),
  )
  const [main, extra] = await Promise.allSettled([stories, linked])
  if (main.status === 'rejected' && extra.status === 'rejected') throw main.reason
  return [
    ...(main.status === 'fulfilled' ? main.value : []),
    ...(extra.status === 'fulfilled' ? extra.value : []),
  ]
}
export async function fetchChannel(
  channel: Channel,
  query: string,
  env: Credentials,
  tag: string,
  seed?: URL,
  coverage?: Coverage,
) {
  if (channel === 'Google News') return indexed(query, undefined, coverage)
  if (channel === 'Mastodon') return mastodon(tag)
  if (channel === 'Hacker News') return hackerNews(query, seed)
  if (!configured(channel, env)) return indexed(query, channel, coverage)
  const post = seed && socialId(seed)
  if (channel === 'X') return xApi(env, query, undefined, post?.channel === 'X' ? post.id : undefined)
  if (channel === 'Reddit') return reddit(env, query)
  return youtube(env, query)
}
