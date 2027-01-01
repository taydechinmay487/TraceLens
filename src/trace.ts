import type { Source, Investigation } from './model.ts'
export const channels = ['X', 'Reddit', 'YouTube', 'Google News', 'Hacker News', 'Mastodon'] as const
export type Channel = (typeof channels)[number]
export type Match = Omit<Source, 'id'>
export interface Coverage {
  channel: Channel
  method: 'API' | 'Index' | 'Feed' | 'Hashtag'
  state: 'ready' | 'ok' | 'unavailable' | 'limited'
  count: number
  detail: string
}
export interface Seed {
  url: string
  title?: string
  author?: string
  time?: number
  note: string
}
export interface Trace {
  input: string
  keywords: string
  seed?: Seed
  checked: number
  coverage: Coverage[]
  skipped: number
}
export type TraceResult = { trace: Trace; hits: Match[] }
export type LiveInvestigation = Investigation & { trace: Trace }
export function socialId(url: URL) {
  const host = url.hostname.toLowerCase().replace(/^(www|mobile|m|old|new|music)\./, '')
  const path = url.pathname
  if (host === 'twitter.com' || host === 'x.com') {
    const m = path.match(/^\/(?:i\/web|[\w]+)\/status\/(\d{1,20})(?:\/|$)/i)
    if (m) return { channel: 'X' as const, id: m[1] }
  }
  if (host === 'youtube.com' || host === 'youtu.be') {
    const id =
      host === 'youtu.be'
        ? path.split('/')[1]
        : url.searchParams.get('v') || path.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1]
    if (id && /^[\w-]{11}$/.test(id)) return { channel: 'YouTube' as const, id }
  }
  if (host === 'reddit.com' || host === 'redd.it') {
    const parts = path.split('/').filter(Boolean)
    const idx = parts.indexOf('comments')
    const id = host === 'redd.it' ? parts[0] : idx === -1 ? '' : parts[idx + 1]
    const comment = idx >= 0 ? parts[idx + 3] : undefined
    if (id && /^[a-z0-9]+$/i.test(id))
      return {
        channel: 'Reddit' as const,
        id,
        comment: comment && /^[a-z0-9]+$/i.test(comment) ? comment : undefined,
      }
  }
  if (
    host === 'news.ycombinator.com' &&
    path === '/item' &&
    /^\d+$/.test(url.searchParams.get('id') || '')
  )
    return { channel: 'Hacker News' as const, id: url.searchParams.get('id')! }
}
export function urlKey(value: string) {
  let u: URL
  try {
    u = new URL(value)
  } catch {
    return value
  }
  const post = socialId(u)
  if (post) return post.channel + ':' + post.id + (post.comment ? '/' + post.comment : '')
  u.hash = ''
  for (const k of [...u.searchParams.keys()])
    if (/^(utm_.+|gclid|fbclid|mc_cid|mc_eid|ref_src)$/i.test(k)) u.searchParams.delete(k)
  u.searchParams.sort()
  return u.href.replace(/\/$/, '')
}
export const linkedUrls = (s: Pick<Source, 'cites' | 'references' | 'text'>) => [
  ...(s.cites ? [s.cites] : []),
  ...(s.references || []),
  ...(s.text.match(/https?:\/\/[^\s<>"']+/giu) || []).map((v) => v.replace(/[.,!?;:)]+$/, '')),
]
