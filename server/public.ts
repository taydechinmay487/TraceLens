import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import ipaddr from 'ipaddr.js'
import { Parser } from 'htmlparser2'
import type { Match } from '../src/trace.ts'

export class PublicError extends Error {}
export function safeAddress(address: string) {
  return ipaddr.isValid(address) && ipaddr.process(address).range() === 'unicast'
}
export function publicLink(value: string) {
  const url = new URL(value)
  if (
    url.username ||
    url.password ||
    url.port ||
    !['https:', 'http:'].includes(url.protocol) ||
    !url.hostname.includes('.') ||
    url.hostname.endsWith('.') ||
    /\.(local|localhost|internal|home|test|invalid|lan)$/i.test(url.hostname) ||
    ipaddr.isValid(url.hostname.replace(/^\[|\]$/g, ''))
  )
    throw new PublicError('Use a public web link with a domain name.')
  url.protocol = 'https:'
  url.hash = ''
  for (const k of [...url.searchParams.keys()]) {
    if (/token|secret|signature|password|credential|^key$|^auth|^sig$/i.test(k))
      throw new PublicError('Use a public link without private access parameters.')
    if (/^(utm_.+|gclid|fbclid|si|ref_src|feature)$/i.test(k)) url.searchParams.delete(k)
  }
  return url
}
// Resolve and validate every hop, then pin the approved address for this request.
// Do not forward cookies, credentials, or arbitrary user headers.
async function readPage(url: URL, signal: AbortSignal) {
  const records = await lookup(url.hostname, { all: true })
  if (!records.length || records.some((r) => !safeAddress(r.address)))
    throw new PublicError('Only public websites are supported.')
  const target = records.find((r) => r.family === 4) || records[0]
  return new Promise<{ body?: string; redirect?: string }>((resolve, reject) => {
    const req = request(
      url,
      {
        signal,
        agent: false,
        family: target.family,
        lookup: (_host, _options, callback) => callback(null, target.address, target.family),
        headers: {
          'User-Agent': 'TraceLens/1.0 (article metadata reader)',
          Accept: 'text/html, application/xhtml+xml',
          'Accept-Encoding': 'identity',
        },
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode || 0) && res.headers.location) {
          resolve({ redirect: res.headers.location })
          res.destroy()
          return
        }
        if (
          res.statusCode !== 200 ||
          !/^(text\/html|application\/xhtml\+xml)/i.test(res.headers['content-type'] || '')
        ) {
          reject(new PublicError('The website did not provide readable article metadata.'))
          res.destroy()
          return
        }
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          body += chunk
          if (body.length > 1_000_000 || /<\/head\s*>/i.test(chunk)) {
            resolve({ body })
            res.destroy()
          }
        })
        res.on('end', () => resolve({ body }))
        res.on('error', reject)
      },
    )
    req.on('error', reject)
    req.end()
  })
}
export function articleInfo(html: string) {
  const meta: Record<string, string> = Object.create(null)
  let title = '',
    inTitle = false,
    json = '',
    ld = false,
    published = ''
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === 'title') inTitle = true
      if (name === 'meta' && attrs.content)
        meta[(attrs.property || attrs.name || attrs.itemprop || '').toLowerCase()] = attrs.content
      if (name === 'script' && attrs.type === 'application/ld+json') {
        ld = true
        json = ''
      }
    },
    ontext(t) {
      if (inTitle) title += t
      if (ld) json += t
    },
    onclosetag(n) {
      if (n === 'title') inTitle = false
      if (n === 'script' && ld) {
        ld = false
        try {
          const obj = JSON.parse(json)
          for (const entry of [obj, ...(Array.isArray(obj) ? obj : obj['@graph'] || [])]) {
            if (
              entry &&
              typeof entry.datePublished === 'string' &&
              /Article|BlogPosting|Report/i.test(String(entry['@type']))
            )
              published = entry.datePublished
          }
        } catch {
          /* An incomplete metadata block is not a timestamp. */
        }
      }
    },
  })
  parser.end(html)
  const date =
    meta['article:published_time'] ||
    meta.datepublished ||
    meta['parsely-pub-date'] ||
    meta.pubdate ||
    meta['dc.date.issued'] ||
    published ||
    ''
  const time = /T\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/i.test(date) ? Date.parse(date) : NaN
  return {
    title: (meta['og:title'] || meta['twitter:title'] || title)
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 350),
    author: (meta['og:site_name'] || meta.author || '').trim().slice(0, 140),
    time,
  }
}
export async function article(input: URL) {
  let url = input
  const signal = AbortSignal.timeout(6500)
  for (let i = 0; i < 4; i++) {
    const result = await readPage(url, signal)
    if (result.redirect) {
      url = publicLink(new URL(result.redirect, url).href)
      continue
    }
    const { title, time, author } = articleInfo(result.body || '')
    if (
      !title ||
      /^(just a moment|access denied|captcha|403 forbidden|verify you are human)/i.test(title)
    )
      break
    const hit: Match = {
      time,
      author: author || url.hostname,
      platform: 'Web',
      type: 'Article',
      text: title,
      url: url.href,
      via: 'Page metadata',
      evidence: 'Publication time supplied by the page.',
    }
    return { title, hit }
  }
  throw new PublicError('Could not resolve this page. Paste its headline or original permalink.')
}
