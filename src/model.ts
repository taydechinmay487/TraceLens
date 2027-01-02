import { linkedUrls, urlKey, type Trace } from './trace.ts'
export const platforms = [
  'X',
  'Reddit',
  'Telegram',
  'Facebook',
  'YouTube',
  'News',
  'Bluesky',
  'Mastodon',
  'Hacker News',
  'Instagram',
  'TikTok',
  'Web',
] as const
export type Platform = (typeof platforms)[number]
export const formats = ['Post', 'Article', 'Image', 'Video'] as const
export type Format = (typeof formats)[number]
export const colors: Record<Platform, string> = {
  X: '#191c22',
  Reddit: '#fc5924',
  Telegram: '#1ba5dc',
  Facebook: '#2772ec',
  YouTube: '#f33144',
  News: '#8856de',
  Bluesky: '#208cdc',
  Mastodon: '#6555d9',
  'Hacker News': '#ed7b20',
  Instagram: '#dc4092',
  TikTok: '#131928',
  Web: '#099786',
}

export interface Source {
  id: string
  author: string
  platform: Platform
  type: Format
  text: string
  time: number
  url?: string
  cites?: string
  via:
    | 'Example'
    | 'Manual'
    | 'Imported'
    | 'Google News'
    | 'Bing News'
    | 'Hacker News'
    | 'Bluesky'
    | 'X API'
    | 'Reddit API'
    | 'YouTube API'
    | 'Mastodon'
    | 'Page metadata'
    | 'X embed'
  references?: string[]
  evidence?: string
  media?: string
  thumb?: string
  frames?: string[]
  fileInfo?: string
}
export interface Investigation {
  id: string
  title: string
  claim: string
  sources: Source[]
  demo?: boolean
  query?: string
  trace?: Trace
  excluded?: string[]
}
export const timeSort = (a: Pick<Source, 'time'>, b: Pick<Source, 'time'>) => a.time - b.time
export const unique = <T>(items: T[]) => [...new Set(items)]
export const monthDay = (time: number) =>
  new Date(time).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
export const clock = (time: number) => new Date(time).toISOString().slice(11, 16)
export const stamp = (time: number) =>
  monthDay(time) + ', ' + new Date(time).getUTCFullYear() + ' · ' + clock(time) + ' UTC'
export function range(a: number, b: number) {
  const y1 = new Date(a).getUTCFullYear(),
    y2 = new Date(b).getUTCFullYear()
  const start = monthDay(a) + (y1 === y2 ? '' : ', ' + y1)
  const end =
    new Date(a).getUTCMonth() === new Date(b).getUTCMonth() && y1 === y2
      ? new Date(b).getUTCDate()
      : monthDay(b)
  return start + (monthDay(a) === monthDay(b) && y1 === y2 ? '' : ' – ' + end) + ', ' + y2
}
export function httpUrl(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096) return
  try {
    const link = new URL(value.trim())
    if (['http:', 'https:'].includes(link.protocol) && !link.username && !link.password) return link.href
  } catch {
    /* Invalid URLs never become clickable links. */
  }
}
export function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/https?:\/\/\S+/gu, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
function tokens(text: string) {
  return new Set(
    normalize(text)
      .split(' ')
      .filter((w) => w.length > 2),
  )
}
function similarity(a: Set<string>, b: Set<string>) {
  if (Math.min(a.size, b.size) < 4) return 0
  let matches = 0
  for (const token of a) if (b.has(token)) matches++
  return matches / (a.size + b.size - matches)
}
export function similarFrame(a: string, b: string) {
  if (
    !/^[a-f0-9]{16}$/i.test(a) ||
    !/^[a-f0-9]{16}$/i.test(b) ||
    /^([0f])\1+$/i.test(a) ||
    /^([0f])\1+$/i.test(b)
  )
    return false
  let distance = 0
  for (let i = 0; i < a.length; i++) {
    let v = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    while (v) {
      distance++
      v &= v - 1
    }
    if (distance > 6) return false
  }
  return true
}
export type LinkKind =
  'Citation' | 'Media reference' | 'Similar frame' | 'Similar wording' | 'Shared link'
export type Edge = { from: Source; to: Source; kind: LinkKind; score?: number }
export interface Signal {
  name: string
  kind: 'burst' | 'media' | 'text' | 'chronology' | 'uncertain'
  summary: string
  note: string
  sources: Source[]
}
const reference = (s: Source) => (s.url ? urlKey(s.url) : s.via === 'Example' ? s.id : undefined)

export function analyze(input: Source[]) {
  const sources = [...input].sort(timeSort)
  const origin = sources.find((s) => reference(s)) || sources[0]
  const edges: Edge[] = []
  const mediaMatches = new Set<Source>(),
    similarTexts = new Set<Source>(),
    conflicts = new Set<Source>()
  const references = new Map(sources.filter(reference).map((s) => [reference(s), s]))
  const shared = new Map<string, Source>()
  const words = sources.map((s) => tokens(s.text))
  const groups = new Map<string, Source[]>()
  let burst: Source[] = []
  for (const [i, to] of sources.entries()) {
    const phrase = normalize(to.text)
    if (phrase.length >= 30) {
      const group = groups.get(phrase) || []
      group.push(to)
      groups.set(phrase, group)
      const recent = group.filter((s) => to.time - s.time <= 120_000)
      const distinct = [
        ...new Map(recent.map((x) => [x.platform + ':' + x.author.toLowerCase(), x])).values(),
      ]
      if (distinct.length > burst.length) burst = distinct
    }
    const urls = linkedUrls(to)
      .map(urlKey)
      .filter((u) => u !== reference(to))
    const parents = urls.map((u) => references.get(u)).filter((s): s is Source => !!s)
    const parent = parents.find((s) => s.time < to.time) || parents[0]
    let sharedEdge: Edge | undefined
    for (const key of urls) {
      const first = shared.get(key)
      if (first && first.time < to.time && !sharedEdge)
        sharedEdge = { from: first, to, kind: 'Shared link' }
      if (!first && (/^https?:\/\/[^/]+\/.+/i.test(key) || /^(X|YouTube|Reddit|Hacker News):/.test(key)))
        shared.set(key, to)
    }
    if (parent && parent.time >= to.time) {
      conflicts.add(to)
      conflicts.add(parent)
    }
    let mediaEdge: Edge | undefined, textEdge: Edge | undefined
    for (let j = 0; j < i; j++) {
      const from = sources[j]
      if (from.time === to.time) continue
      if (!mediaEdge) {
        const same = to.media && to.media === from.media
        const frames = !same && to.frames?.some((f) => from.frames?.some((g) => similarFrame(f, g)))
        if (same || frames) {
          mediaEdge = { from, to, kind: same ? 'Media reference' : 'Similar frame' }
          mediaMatches.add(from)
          mediaMatches.add(to)
        }
      }
      const score = similarity(words[i], words[j])
      if (score >= 0.68 && score > (textEdge?.score || 0))
        textEdge = { from, to, kind: 'Similar wording', score }
    }
    const edge: Edge | undefined =
      parent && parent.time < to.time
        ? { from: parent, to, kind: 'Citation' }
        : mediaEdge || sharedEdge || textEdge
    if (edge) edges.push(edge)
    if (textEdge && !to.cites) {
      similarTexts.add(textEdge.from)
      similarTexts.add(to)
    }
  }
  const signals: Signal[] = []
  if (burst.length >= 4)
    signals.push({
      kind: 'burst',
      name: 'Coordinated amplification',
      summary: burst.length + ' distinct account labels posted the same wording within two minutes.',
      note: 'This timing can also reflect organic sharing or scheduled posts. It does not establish coordination or intent.',
      sources: burst,
    })
  if (mediaMatches.size > 1)
    signals.push({
      kind: 'media',
      name: 'Media reuse',
      summary:
        mediaMatches.size +
        ' records share a media reference or a visually similar frame with an earlier record.',
      note: 'Shared assets can travel with different captions. Inspect the originals before drawing conclusions about edits or context.',
      sources: [...mediaMatches].sort(timeSort),
    })
  if (conflicts.size)
    signals.push({
      kind: 'chronology',
      name: 'Timestamp conflicts',
      summary: 'A citation points to a record with the same or a later publication time.',
      note: 'Check time zones, edits and timestamp precision. These citations are excluded from the map.',
      sources: [...conflicts].sort(timeSort),
    })
  if (similarTexts.size >= 3 && burst.length < 4)
    signals.push({
      kind: 'text',
      name: 'Similar wording',
      summary: similarTexts.size + ' records are linked by substantially overlapping words.',
      note: 'These may be syndicated articles, independent coverage of the same event, or copied posts.',
      sources: [...similarTexts].sort(timeSort),
    })
  const direct = edges.filter((e) => e.kind === 'Citation' && e.from === origin)
  const citing = unique(
    direct
      .map((e) => e.to.platform + ':' + e.to.author.toLowerCase())
      .filter((a) => a !== origin.platform + ':' + origin.author.toLowerCase()),
  )
  const otherPlatforms = unique(
    direct.filter((e) => e.to.platform !== origin.platform).map((e) => e.to.platform),
  )
  const indexed =
    origin &&
    !['Manual', 'Imported', 'Google News', 'Bing News', 'Page metadata', 'X embed'].includes(origin.via)
  const possible = sources.filter((s) => s !== origin && s.time <= origin.time)
  const tied = possible.length > 0
  if (tied)
    signals.push({
      kind: 'uncertain',
      name: 'Other possible origins',
      summary:
        'Some records have an earlier reported date without a source link or share the first timestamp.',
      note: 'Compare the records below. A confirmed earlier permalink or a more precise timestamp could change the order.',
      sources: [...possible, origin].sort(timeSort),
    })
  const factors: [string, number, number][] = [
    ['Timestamp and source reference', origin && reference(origin) ? (indexed ? 40 : 20) : 0, 40],
    ['Distinct accounts citing the source', Math.min(3, citing.length) * 10, 30],
    ['Other platforms citing the source', Math.min(2, otherPlatforms.length) * 10, 20],
    [
      'Unique earliest time, no date conflicts',
      !tied && !conflicts.size && sources.length > 1 ? 10 : 0,
      10,
    ],
  ]
  const confidence = factors.reduce((sum, [, n]) => sum + n, 0)
  return {
    sources,
    origin,
    edges,
    signals,
    confidence,
    factors,
    direct,
    hasReference: !!origin && !!reference(origin),
    platforms: unique(sources.map((s) => s.platform)),
  }
}
export type Analysis = ReturnType<typeof analyze>
