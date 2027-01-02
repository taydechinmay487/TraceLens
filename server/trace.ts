import type { IncomingMessage, ServerResponse } from 'node:http'
import { normalize, timeSort, unique } from '../src/model.ts'
import {
  channels,
  linkedUrls,
  socialId,
  urlKey,
  type Channel,
  type TraceResult,
  type Coverage,
  type Seed,
  type Match,
} from '../src/trace.ts'
import { article, publicLink, PublicError } from './public.ts'
import {
  cleanText,
  describe,
  directSeed,
  fetchChannel,
  json,
  ServiceError,
  validHit,
  type Credentials,
} from './providers.ts'

const common = new Set(
  'a an the and or of in to from on is at by with this that these those for about has have had he she are i it its was were as if than just be will would could should can who when where why what how you their my did does do our into as says said here there they his after latest breaking news update video footage shows via today yesterday new watch live report says'.split(
    ' ',
  ),
)
export function terms(text: string) {
  const words = normalize(text.replace(/\b(?:pic\.)?(?:twitter|x)\.com\/\S+/gi, ''))
    .split(' ')
    .filter(Boolean)
  const useful = unique(words.filter((w) => w.length > 1 && !common.has(w)))
  return (useful.length ? useful : unique(words)).map((s) => s.slice(0, 48)).slice(0, 10)
}
function chooseWords(text: string) {
  const words = terms(text)
  if (words.length <= 6) return words
  const ranked = words.map((w, i) => ({
    w,
    i,
    score: Math.min(10, w.length) + (text.includes(w.toUpperCase()) ? 2 : 0) - i * 0.45,
  }))
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .sort((a, b) => a.i - b.i)
    .map((r) => r.w)
}
export function matchReason(hit: Match, words: string[], seed?: Seed) {
  if (seed && linkedUrls(hit).some((u) => urlKey(u) === urlKey(seed.url)))
    return 'Links to the pasted source.'
  const tokens = new Set(normalize(hit.text).split(' '))
  const count = words.filter((w) => tokens.has(w)).length
  if (hit.platform === 'Mastodon' && words.length > 1 && tokens.has(words.join('')))
    return 'Includes the matching hashtag.'
  if (seed?.title && words.length <= 3 && !normalize(hit.text).includes(normalize(seed.title))) return ''
  if (count === words.length && count) return 'Matches all ' + count + ' search terms.'
  if (count >= 3 && count / words.length >= 0.7)
    return 'Matches ' + count + ' of ' + words.length + ' search terms.'
  return ''
}
function friendly(error: unknown) {
  if (error instanceof PublicError || error instanceof ServiceError) return error.message
  if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name))
    return 'Request timed out.'
  return 'No readable response from the provider.'
}
interface Embed {
  author_name: string
  title?: string
  url?: string
  html?: string
}
async function preview(
  url: URL,
  env: Credentials,
  selected: Channel[],
): Promise<{ seed: Seed; rows: Match[] }> {
  const post = socialId(url)
  const seed: Seed = { url: url.href, note: '' }
  const rows: Match[] = []
  if (post && !selected.includes(post.channel))
    throw new PublicError('Include ' + post.channel + ' to look up this link.')
  try {
    if (post) {
      if (post.channel === 'YouTube') seed.url = 'https://www.youtube.com/watch?v=' + post.id
      if (post.channel === 'Reddit' && url.hostname === 'redd.it')
        seed.url = 'https://www.reddit.com/comments/' + post.id + '/'
      let failure = ''
      try {
        rows.push(...(await directSeed(url, env)))
      } catch (e) {
        failure = friendly(e)
      }
      const direct = rows.find((s) => s.url && urlKey(s.url) === urlKey(seed.url))
      if (direct) {
        seed.title = direct.text.slice(0, 300)
        seed.author = direct.author
        seed.time = direct.time
        seed.note = 'Publication time from ' + direct.via + '.'
        direct.evidence = 'Pasted link. ' + seed.note
        return { seed, rows }
      }
      if (post.channel === 'Hacker News') throw new PublicError(failure || 'Story unavailable.')
      const endpoint = {
        X: 'https://publish.x.com/oembed',
        Reddit: 'https://www.reddit.com/oembed',
        YouTube: 'https://www.youtube.com/oembed',
      }[post.channel]
      const result = await json<Embed>(
        endpoint + '?' + new URLSearchParams({ url: seed.url, format: 'json', omit_script: '1' }),
      )
      const html = result.html || ''
      seed.title = cleanText(
        result.title ||
          (post.channel === 'X'
            ? html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]
            : html.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i)?.[1]) ||
          '',
      ).slice(0, 350)
      seed.author = cleanText(result.author_name || '')
      if (post.channel === 'X' && seed.title && result.url && urlKey(result.url) === urlKey(seed.url)) {
        // Only accept the timestamp in a Snowflake ID if the embed confirms
        // the post and its visible publication day agrees with that timestamp.
        const time = Number(BigInt(post.id) >> 22n) + 1288834974657
        const day = Date.parse(
          cleanText(html.match(/>([A-Za-z]+ \d{1,2}, \d{4})<\/a>\s*<\/blockquote>/)?.[1] || '') + ' UTC',
        )
        if (time >= day && time < day + 86400000 && time <= Date.now()) {
          seed.time = time
          seed.note = 'Post ID timestamp agrees with the day shown by X.'
          rows.push({
            url: seed.url,
            platform: 'X',
            type: 'Post',
            via: 'X embed',
            text: seed.title,
            author: seed.author || 'X',
            time,
            evidence: seed.note,
          })
        }
      }
      if (!seed.time)
        seed.note =
          (failure ? failure + ' ' : '') +
          'The public preview has no confirmed timestamp. This link is excluded from the timeline.'
    } else {
      if (/(^|\.)(reddit\.com|twitter\.com|x\.com|youtube\.com|youtu\.be|redd\.it)$/i.test(url.hostname))
        throw new PublicError('Paste a full post or video permalink, or use the claim text.')
      const { title, hit } = await article(url)
      seed.title = title
      seed.author = hit.author
      if (validHit(hit)) {
        seed.time = hit.time
        seed.note = 'Page supplied a publication time.'
        rows.push(hit)
      } else
        seed.note =
          'No precise publication time in the page metadata. The link is excluded from the timeline.'
    }
  } catch (e) {
    seed.note = friendly(e)
  }
  if (!seed.title) {
    const path = decodeURIComponent(url.pathname)
      .split('/')
      .filter(Boolean)
      .filter((part) => part.split(/[-_]+/).length >= 4)
      .at(-1)
    if (path) {
      seed.title = path.replace(/(\.html?)?$/i, '').replace(/[_-]/g, ' ')
      seed.note += ' Search terms came from the link text only.'
    }
  }
  return { seed, rows }
}
export async function traceQuery(
  input: string,
  selected: Channel[],
  env: Credentials = {},
): Promise<TraceResult> {
  const cleaned = input.trim()
  if (cleaned.length < 2 || cleaned.length > 2400 || !selected.length)
    throw new PublicError('Enter a claim or link and choose at least one platform.')
  const isLink =
    /^(https?:\/\/|www\.|(?:x\.com|reddit\.com|twitter\.com|youtu\.be|youtube\.com|redd\.it)\/)/i.test(
      cleaned,
    )
  if (!isLink && /^[\w+.-]+:\/\//.test(cleaned)) throw new PublicError('Paste an HTTP or HTTPS link.')
  let url: URL | undefined
  if (isLink) {
    try {
      url = publicLink(/^https?:\/\//i.test(cleaned) ? cleaned : 'https://' + cleaned)
    } catch (e) {
      throw e instanceof PublicError ? e : new PublicError('Paste a valid public URL.')
    }
  }
  const { seed, rows } = url
    ? await preview(url, env, selected)
    : { seed: undefined, rows: [] as Match[] }
  const text = url ? seed?.title || '' : cleaned
  const words = chooseWords(text)
  const query = words.join(' ').slice(0, 170)
  const tag = text.match(/#([\p{L}\p{N}_]+)/u)?.[1] || words.slice(0, 3).join('').slice(0, 60)
  if (!query || !tag)
    throw new PublicError(
      (seed?.note || '') + ' Paste the public post text or a few distinctive keywords to continue.',
    )
  const results = await Promise.all(
    selected.map(async (channel) => {
      const coverage = describe(channel, env)
      let hits: Match[] = []
      try {
        const found = await fetchChannel(
          channel,
          query,
          env,
          tag,
          seed ? new URL(seed.url) : url,
          coverage,
        )
        if (channel === 'Mastodon') coverage.detail = 'Public #' + tag + ' timeline on mastodon.social.'
        const reasons = new Map<string, string>()
        for (const hit of found) {
          const reason = matchReason(hit, words, seed)
          if (reason && hit.url) reasons.set(urlKey(hit.url), reason)
        }
        const keys = new Set(reasons.keys())
        // Include a native parent even when its wording differs from a repost.
        for (const hit of found)
          if (hit.url && keys.has(urlKey(hit.url))) {
            for (const link of linkedUrls(hit))
              if (!reasons.has(urlKey(link)))
                reasons.set(urlKey(link), 'Referenced by a matching record.')
          }
        for (const hit of found) {
          const reason = hit.url && reasons.get(urlKey(hit.url))
          if (!reason || !validHit(hit)) continue
          hits.push({ ...hit, evidence: [reason, hit.evidence].filter(Boolean).join(' ') })
        }
        coverage.state = coverage.method === 'Index' ? 'limited' : 'ok'
      } catch (e) {
        coverage.state = 'unavailable'
        coverage.detail = friendly(e)
      }
      return { coverage, hits }
    }),
  )
  const seen = new Map<string, Match>()
  for (const s of rows) if (validHit(s)) seen.set(urlKey(s.url!), s)
  const coverage: Coverage[] = []
  let skipped = 0
  for (const result of results) {
    for (const hit of result.hits) {
      const key = urlKey(hit.url!)
      if (seen.has(key)) {
        skipped++
        continue
      }
      seen.set(key, hit)
      result.coverage.count++
    }
    coverage.push(result.coverage)
  }
  const hits = [...seen.values()].sort(timeSort)
  return {
    trace: {
      input: seed?.url || cleaned,
      keywords: query,
      seed,
      checked: Date.now(),
      coverage,
      skipped,
    },
    hits,
  }
}

export function createHandler(env: Credentials) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'GET') {
      res.end(JSON.stringify(channels.map((c) => describe(c, env))))
      return
    }
    try {
      if (
        req.method !== 'POST' ||
        !req.headers['content-type']?.startsWith('application/json') ||
        req.headers['x-tracelens'] !== '1' ||
        (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
      )
        throw new PublicError('Use the TraceLens app to search.')
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 12000) throw new PublicError('Input too long.')
      }
      const data = JSON.parse(body)
      const selected = channels.filter(
        (channel) => Array.isArray(data.channels) && data.channels.includes(channel),
      )
      const result = await traceQuery(typeof data.input === 'string' ? data.input : '', selected, env)
      res.end(JSON.stringify(result))
    } catch (e) {
      res.statusCode = 400
      res.end(
        JSON.stringify({
          error:
            e instanceof PublicError
              ? e.message
              : 'Could not trace this input. Check the link or paste the claim text.',
        }),
      )
    }
  }
}
